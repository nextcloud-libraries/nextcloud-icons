/*
 * SPDX-License-Identifier: Apache-2.0
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 */

import { spawn } from 'node:child_process'
import { Dirent, existsSync, opendirSync } from 'node:fs'
import { cp, mkdir, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import process from 'node:process'

const MS_VARIANT = 'materialsymbolsoutlined'
const MS_REPO = 'https://github.com/google/material-design-icons.git'
const MS_SUFFIXES = ['_20px', '_fill1_20px']
// Same source as upstream's update/update_symbols.py
const MS_METADATA_URL = 'https://fonts.google.com/metadata/icons?incomplete=1'

const temporaryDir = resolve(import.meta.dirname, '../_temporary')
const symbolsDir = resolve(import.meta.dirname, '../symbols')

await main()

async function main() {
	try {
		console.error('- 🧹 Cleanup temporary directory...')
		await cleanup()
		console.error('  |- ✅ Done')
		console.error('- ⬇️  Fetching upstream metadata...')
		const metadata = await fetchMetadata()
		console.error('  |- ✅ Done')
		console.error('- ⬇️  Cloning upstream repository...')
		await cloneUpstream()
		console.error('  |- ✅ Done')
		console.error('- Updating symbols...')
		await updateSymbols()
		await writeFile(join(symbolsDir, 'metadata.json'), JSON.stringify(metadata, null, 2) + '\n')
		console.error('  |- ✅ Done')
	} catch (error) {
		console.error('  |- ❌ Failed')
		console.error(error)
		process.exit(1)
	}
}

async function updateSymbols() {
	console.error('  |- 🧹 Removing old symbols...')
	await rm(symbolsDir, { recursive: true, force: true })
	await mkdir(symbolsDir)

	const promises = []
	const dir = opendirSync(join(temporaryDir, 'symbols', 'web'))
	let entry: Dirent<string> | null

	console.error('  |- Start moving files...')
	const interval = setInterval(() => {
		writeProgress(`  |- 🚚 Updating symbols (${promises.length})...`)
	})
	while(entry = await dir.read()) {
		if (!entry.isDirectory()) {
			continue
		}

		for (const suffix of MS_SUFFIXES) {
			const symbol = join(entry.parentPath, entry.name, MS_VARIANT, `${entry.name}${suffix}.svg`)
			if (existsSync(symbol)) {
				promises.push(cp(symbol, join(symbolsDir, entry.name, `${entry.name}${suffix}.svg`)))
			}
		}
	}

	try {
		await Promise.all(promises)
	} finally {
		clearInterval(interval)
		process.stderr.write("\n"); // end the line
	}
}

/**
 * Fetch the icon metadata (tags, categories, ...) used by the build to generate the search tags.
 */
async function fetchMetadata() {
	const response = await fetch(MS_METADATA_URL)
	if (!response.ok) {
		throw new Error(`Fetching metadata failed: ${response.status} ${response.statusText}`)
	}

	// The response starts with an anti-JSON-hijacking prefix: )]}'
	const text = await response.text()
	const { families, icons } = JSON.parse(text.slice(text.indexOf('{')))
	if (!Array.isArray(icons) || icons.length === 0) {
		throw new Error('Fetched metadata contains no icons')
	}
	return { families, icons }
}

async function cleanup() {
	if (existsSync(temporaryDir)) {
		await rm(temporaryDir, { recursive: true  })
	}
}

async function cloneUpstream() {
	console.error('  |- Initialize git repository...')
	await execCommand(`git`, ['clone', '--no-checkout', '--depth=1', '--sparse', '--filter=blob:none', MS_REPO, temporaryDir])
	console.error('  |- Sparse checkout repository...')
	await execCommand(`git`, ['-C', temporaryDir, 'sparse-checkout', 'init', '--cone', '--sparse-index'])
	await execCommand(`git`, ['-C', temporaryDir, 'sparse-checkout', 'add', 'symbols/web/'])

	const interval = createLoadingSpinner('Checkout files...')
	try {
		await execCommand(`git`, ['-C', temporaryDir, 'checkout', '--progress'])
	} finally {
		clearInterval(interval)
		process.stderr.write("\n"); // end the line
	}
}

function execCommand(command: string, args: string[] = []) {
	console.info('$ ' + command + ' ' + args.join(' '))
	const child = spawn(command, args)
	child.stdout.pipe(process.stdout)
	child.stderr.pipe(process.stdout)

	return new Promise<void>((resolve, reject) => {
		child.on('exit', (code) => {
			if (code === 0) {
				resolve()
			} else {
				reject(new Error(`Command "${command}" exited with code ${code}`))
			}
		})
	})
}

function createLoadingSpinner(message: string) {
	let progress = 0
	return setInterval(() => {
		progress = (progress + 1) % 4
		writeProgress('  |- ' + [
			'-',
			'\\',
			'|',
			'/',
		][progress] + ' ' + message)
	}, 200)
}

/**
 * Overwrite the current line with a progress message.
 * Only on a terminal, without one (e.g. in CI) clearLine and cursorTo do not exist.
 *
 * @param message - The progress message
 */
function writeProgress(message: string) {
	if (!process.stderr.isTTY) {
		return
	}
	process.stderr.clearLine(0)
	process.stderr.cursorTo(0)
	process.stderr.write(message)
}
