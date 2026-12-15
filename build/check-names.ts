/*
 * SPDX-License-Identifier: Apache-2.0
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 */

/**
 * Compare the icon names of a previous build with the current build.
 * Icon names are an API contract: every name that was valid before (icon or alias)
 * must still be valid, either as icon or as alias.
 *
 * Usage: node build/check-names.ts <previous-build-dir> [--strict] [--markdown <file>]
 * - previous-build-dir: directory containing a previous build (`dist/names.js` and `aliases.json`)
 * - --strict: exit with an error if a name was removed
 * - --markdown: write a markdown report to the given file
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import process from 'node:process'

const rootDir = resolve(import.meta.dirname, '..')

const [previousDir] = process.argv.slice(2).filter((arg, index, args) => !arg.startsWith('--') && args[index - 1] !== '--markdown')
const strict = process.argv.includes('--strict')
const markdownFile = process.argv.includes('--markdown') ? process.argv[process.argv.indexOf('--markdown') + 1] : undefined

if (!previousDir || (process.argv.includes('--markdown') && !markdownFile)) {
	console.error('Usage: node build/check-names.ts <previous-build-dir> [--strict] [--markdown <file>]')
	process.exit(2)
}

const previous = await readNames(resolve(previousDir))
const current = await readNames(rootDir)

const removed = [...previous.all].filter((name) => !current.all.has(name)).sort()
const added = [...current.icons].filter((name) => !previous.icons.has(name)).sort()
const addedAliases = [...current.aliases].filter((name) => !previous.aliases.has(name)).sort()

const report = [
	'### Removed icon names',
	removed.length
		? 'These names were valid before and are gone now. Add an alias in `build/custom-mapping.json`, or release this as a breaking change (label `breaking`).\n\n' + list(removed)
		: 'None',
	'',
	'### Added icons',
	added.length ? list(added) : 'None',
	'',
	'### Added aliases',
	addedAliases.length ? list(addedAliases) : 'None',
	'',
].join('\n')

console.log(report)
if (markdownFile) {
	writeFileSync(markdownFile, report)
}

if (removed.length) {
	const message = `${removed.length} icon name(s) removed without alias: ${removed.join(', ')}`
	if (strict) {
		console.log(`::error title=Icon names removed::${message}`)
		process.exit(1)
	}
	console.log(`::warning title=Icon names removed::${message}`)
}

/**
 * Read the icon names and aliases of a build.
 *
 * @param dir - The directory containing the build output
 */
async function readNames(dir: string) {
	const namesFile = join(dir, 'dist', 'names.js')
	const aliasesFile = join(dir, 'aliases.json')
	if (!existsSync(namesFile) || !existsSync(aliasesFile)) {
		throw new Error(`No build found in "${dir}", run "npm run build" there first`)
	}

	const { iconNames } = await import(pathToFileURL(namesFile).href) as { iconNames: readonly string[] }
	const aliases = Object.keys(JSON.parse(readFileSync(aliasesFile, 'utf-8')))
	return {
		icons: new Set(iconNames),
		aliases: new Set(aliases),
		all: new Set([...iconNames, ...aliases]),
	}
}

/**
 * Format names as markdown list.
 *
 * @param names - The names
 */
function list(names: string[]) {
	return names.map((name) => `- \`${name}\``).join('\n')
}
