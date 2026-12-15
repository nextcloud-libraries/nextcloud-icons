/*
 * SPDX-License-Identifier: Apache-2.0
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 */

import type { Dirent } from 'node:fs'

import { readFileSync, opendirSync, mkdirSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import SVGSpriter from 'svg-sprite'
import customVariantMappings from './custom-mapping.json' with { type: 'json' }
import metadata from '../symbols/metadata.json' with { type: 'json' }

const rootDir = resolve(import.meta.dirname, '..')
const symbolsDir = join(rootDir, 'symbols')
const iconsDir = join(rootDir, 'icons')
const distDir = join(rootDir, 'dist')
const ICON_NAME = /^[a-z0-9_]{1,64}$/

const icons: string[] = []

let numSprites = 0
await main()

async function main() {
	process.stdout.write(`Bundling icons (with ${Object.keys(customVariantMappings.variants).length} variants)...\n`)
	const sprite = await generateBundle('_20px', '_fill1_20px', customVariantMappings.variants)
	icons.sort()

	process.stdout.write('Writing icon files...\n')
	writeIcons(parseSprite(sprite))
	process.stdout.write('Writing aliases...\n')
	writeAliases()
	process.stdout.write('Generating metadata...\n')
	await generateMetadata()
	process.stdout.write('Generating Typescript types...\n')
	await generateTypes()
}

/**
 * Generate the SVG sprite map.
 *
 * @param suffix - The suffix of the icons to use
 * @param variantSuffix - The suffix of the variant icons to use (see custom mappings)
 * @param variantEntries - The custom variant mappings to use (see custom-mapping.json)
 */
async function generateBundle(suffix: string, variantSuffix: string, variantEntries: Record<string, string>) {
	const spriter = new SVGSpriter({
		dest: iconsDir,
		mode: { symbol: true },
	})

	const ignoredIcons = customVariantMappings.ignored.map((regex) => new RegExp(regex))

	const dir = opendirSync(symbolsDir)
	let entry: Dirent<string> | null
	while(entry = await dir.read()) {
		// keep a constant reference as the narrowing of `entry` is lost in callbacks
		const name = entry.name
		const symbolPath = join(symbolsDir, name, `${name}${suffix}.svg`)
		if (entry.isDirectory() && existsSync(symbolPath)) {
			if (name in variantEntries) {
				const variantPath = join(symbolsDir, name, `${name}${variantSuffix}.svg`)
				if (existsSync(variantPath)) {
					spriter.add(`i-${variantEntries[name]}.svg`, null, readFileSync(variantPath, 'utf-8'))
					icons.push(variantEntries[name])
					logSprite(name, variantEntries[name])
				}
			}

			if (ignoredIcons.every((regex) => !regex.test(name))) {
				spriter.add(`i-${name}.svg`, null, readFileSync(symbolPath, 'utf-8'))
				icons.push(name)
				logSprite(name)
			}
		}
	}

	const { result } = await spriter.compileAsync();
	const sprite = result.symbol.sprite.contents.toString() as string

	if ('clearLine' in process.stdout && !process.argv.includes('--verbose')) {
		process.stdout.clearLine(0)
		process.stdout.cursorTo(0)
	}
	process.stdout.write(`Finished bundling ${numSprites} sprites!\n`)

	return sprite.replaceAll(/(<symbol [^>]+)(xmlns="[^"]+")/g, '$1')
}

/**
 * Log the current progress of the bundling process.
 * If the output is a terminal, it will overwrite the previous line (if not in verbose mode),
 * otherwise it will print a new line for each sprite.
 *
 * @param name - The name of the icon being added
 * @param variantName - The name of the variant being added (if applicable)
 */
function logSprite(name: string, variantName?: string) {
	const message = `Added ${variantName ?? name}${variantName ? ` (${name})` : ''} to bundle (${++numSprites} sprites)`
	if ('clearLine' in process.stdout && !process.argv.includes('--verbose')) {
		// not verbose and not piped into a file (no clearLine support))
		process.stdout.clearLine(0)
		process.stdout.cursorTo(0)
		process.stdout.write(message)
	} else {
		process.stdout.write(message + '\n')
	}
}

/**
 * Split the optimized sprite into its symbols.
 *
 * @param sprite - The sprite created by generateBundle
 */
function parseSprite(sprite: string): Map<string, { viewBox: string, body: string }> {
	const symbols = new Map<string, { viewBox: string, body: string }>()
	for (const [, attributes, body] of sprite.matchAll(/<symbol\b([^>]*)>(.*?)<\/symbol>/gs)) {
		const name = attributes.match(/\bid="i-([^"]+)"/)?.[1]
		const viewBox = attributes.match(/\bviewBox="([^"]+)"/)?.[1]
		if (!name || !viewBox || !ICON_NAME.test(name)) {
			throw new Error(`Invalid symbol: ${attributes}`)
		}
		symbols.set(name, { viewBox, body: body.trim() })
	}
	return symbols
}

/**
 * Write one file per icon.
 * The file renders as image and works as target of `<use href="….svg#i">`.
 * The outer viewBox must not reuse the symbol viewBox, otherwise its offset is applied twice.
 *
 * @param symbols - The icon symbols
 */
function writeIcons(symbols: Map<string, { viewBox: string, body: string }>) {
	rmSync(iconsDir, { recursive: true, force: true })
	mkdirSync(iconsDir)
	for (const [name, { viewBox, body }] of symbols) {
		writeFileSync(
			join(iconsDir, `${name}.svg`),
			`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" width="20" height="20"><symbol id="i" viewBox="${viewBox}">${body}</symbol><use href="#i"/></svg>\n`,
		)
	}
}

/**
 * Write the aliases.json file mapping previous icon names to current ones.
 */
function writeAliases() {
	const aliases: Record<string, string> = customVariantMappings.aliases
	for (const [alias, name] of Object.entries(aliases)) {
		if (!ICON_NAME.test(alias) || icons.includes(alias)) {
			throw new Error(`Invalid alias "${alias}"`)
		}
		if (!icons.includes(name)) {
			throw new Error(`Alias "${alias}" points to unknown icon "${name}"`)
		}
	}

	const sorted = Object.fromEntries(Object.entries(aliases).sort(([a], [b]) => a.localeCompare(b)))
	writeFileSync(join(rootDir, 'aliases.json'), JSON.stringify(sorted, null, '\t') + '\n')
}

/**
 * Generate the metadata.json file.
 */
async function generateMetadata() {
	const availableTags = (metadata as { icons: any[] }).icons
		.filter((icon) => !icon.unsupported_families.includes("Material Symbols"))

	const customTags: Record<string, string[]> = customVariantMappings.tags
	const data = icons.map((icon) => {
		if (icon in customTags) {
			return [icon, customTags[icon]]
		}
		const tags = availableTags.find((availableIcon) => availableIcon.name === icon)?.tags ?? icon.split('_')
		return [icon, tags]
	})

	writeFileSync(join(rootDir, 'metadata.json'), JSON.stringify(Object.fromEntries(data), null, 2))
}

/**
 * Generate the type definitions and the list of icon names.
 */
async function generateTypes() {
	// REUSE-IgnoreStart
	const header = `/*!
 * SPDX-License-Identifier: Apache-2.0
 * SPDX-FileCopyrightText: ${new Date().getUTCFullYear()} Nextcloud GmbH and Nextcloud contributors
 */
`
	// REUSE-IgnoreEnd

	rmSync(distDir, { recursive: true, force: true })
	mkdirSync(distDir)
	writeFileSync(join(distDir, 'index.js'), `${header}\nexport {}\n`)
	writeFileSync(join(distDir, 'index.d.ts'), `${header}\nexport type IconName = ${icons.map((icon) => `'${icon}'`).join('\n\t| ')}\n`)
	writeFileSync(join(distDir, 'names.js'), `${header}\nexport const iconNames = Object.freeze(${JSON.stringify(icons)})\n`)
	writeFileSync(join(distDir, 'names.d.ts'), `${header}\nimport type { IconName } from './index.js'\n\nexport declare const iconNames: readonly IconName[]\n`)
}
