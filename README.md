<!--
  - SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
  - SPDX-License-Identifier: CC0-1.0
-->

# @nextcloud/icons

The Nextcloud icon set, based on [Material Symbols](https://github.com/google/material-design-icons) (outlined, 20px optical size).

The Nextcloud server ships these icons as static files and resolves icon names to URLs,
so apps refer to icons by name instead of bundling them.

## Package content

| Path | Content |
| --- | --- |
| `icons/{name}.svg` | One file per icon. Renders as image (`<img>`, CSS mask) and works as target of `<use href="….svg#i">`. |
| `@nextcloud/icons` | The `IconName` type, no runtime code. |
| `@nextcloud/icons/names` | `iconNames`, the list of all icon names. |
| `aliases.json` | Previous icon names that keep working, mapped to the current name. |
| `metadata.json` | Search tags per icon, intended for icon pickers. |

```ts
import type { IconName } from '@nextcloud/icons'
```

## Versioning

Icon names are an API contract, they are used in API responses and stored by apps.

- **major**: an icon is removed or renamed without alias
- **minor**: new icons or new aliases
- **patch**: changed icon shapes or search tags

Renamed icons keep their old name as alias.

## Development

- `npm run update` fetches the latest Material Symbols into `symbols/`
- `npm run build` generates the package content
- `build/custom-mapping.json` configures filled variants, tags, ignored icons and aliases

## License

The icons are licensed under Apache-2.0, Copyright Google LLC.
