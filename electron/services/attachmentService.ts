import { dialog, shell } from 'electron'
import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { extname, isAbsolute, join, normalize, sep } from 'node:path'
import { getAttachmentsDir } from '../db/paths'
import { AppError, NotFoundError, ValidationError } from '../lib/errors'

// Allowed attachment categories — one subfolder each under userData/attachments.
const CATEGORIES = ['prescriptions', 'damage', 'delivery', 'misc'] as const
export type AttachmentCategory = (typeof CATEGORIES)[number]

const ALLOWED_EXT = new Set(['.pdf', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.tif', '.tiff'])

function assertCategory(category: string): AttachmentCategory {
  if (!(CATEGORIES as readonly string[]).includes(category)) {
    throw new ValidationError(`Unknown attachment category: ${category}`)
  }
  return category as AttachmentCategory
}

/** Resolve a stored relative path (e.g. "prescriptions/uuid.pdf") to an absolute path, guarding traversal. */
function resolveRelative(relativePath: string): string {
  const root = getAttachmentsDir()
  const normalized = normalize(relativePath).replace(/^[/\\]+/, '')
  const abs = join(root, normalized)
  // Defense-in-depth: never escape the attachments root.
  if (!abs.startsWith(root + sep) && abs !== root) {
    throw new ValidationError('Invalid attachment path')
  }
  return abs
}

export const attachmentService = {
  /**
   * Copy an existing file into the attachments store under the given category.
   * Returns a DB-storable RELATIVE path ("category/uuid.ext"); the file content is
   * never embedded in the DB and never fetched from the network.
   */
  saveFromPath(category: string, sourcePath: string): { relativePath: string } {
    const cat = assertCategory(category)
    if (!sourcePath || !isAbsolute(sourcePath) || !existsSync(sourcePath)) {
      throw new NotFoundError('Source file not found')
    }
    const ext = extname(sourcePath).toLowerCase()
    if (!ALLOWED_EXT.has(ext)) {
      throw new ValidationError(`Unsupported file type: ${ext || '(none)'}`)
    }
    const dir = join(getAttachmentsDir(), cat)
    mkdirSync(dir, { recursive: true })
    const fileName = `${randomUUID()}${ext}`
    copyFileSync(sourcePath, join(dir, fileName))
    return { relativePath: `${cat}/${fileName}` }
  },

  /** Show a file picker, then store the chosen file. Returns null if the user cancels. */
  async pick(category: string): Promise<{ relativePath: string } | null> {
    assertCategory(category)
    const res = await dialog.showOpenDialog({
      title: 'Attach a file',
      properties: ['openFile'],
      filters: [
        { name: 'Documents & images', extensions: ['pdf', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'tif', 'tiff'] }
      ]
    })
    if (res.canceled || res.filePaths.length === 0) return null
    return this.saveFromPath(category, res.filePaths[0])
  },

  /** Open a stored attachment with the OS default app. */
  async open(relativePath: string): Promise<true> {
    const abs = resolveRelative(relativePath)
    if (!existsSync(abs)) throw new NotFoundError('Attachment file not found')
    const err = await shell.openPath(abs)
    if (err) throw new AppError(err, 'OPEN_FAILED')
    return true
  },

  /** Reveal a stored attachment in the OS file manager. */
  reveal(relativePath: string): true {
    const abs = resolveRelative(relativePath)
    if (!existsSync(abs)) throw new NotFoundError('Attachment file not found')
    shell.showItemInFolder(abs)
    return true
  }
}
