import crypto from 'crypto'
import fs from 'fs/promises'
import path from 'path'
import { cloudinary, isCloudinaryConfigured } from '../../config/cloudinary'
import { prisma } from '../../config/db'
import { env } from '../../config/env'
import { AppError } from '../../utils/appError'

const LOCAL_UPLOAD_DIR = path.resolve(env.UPLOAD_DIR)

function sanitizeExt(originalName: string): string {
  const ext = path.extname(originalName).toLowerCase()
  return /^\.[a-z0-9]{1,10}$/.test(ext) ? ext : ''
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function detectFileCategory(mimeType: string): string {
  if (mimeType.startsWith('image/')) return 'Image'
  if (mimeType === 'application/pdf') return 'PDF'
  if (mimeType.includes('word') || mimeType.includes('text') || mimeType.includes('csv')) return 'Document'
  if (mimeType.includes('sheet') || mimeType.includes('excel')) return 'Spreadsheet'
  return 'File'
}

export function formatFileRecord(
  file: {
    id: string
    uploaderId: string
    originalName: string
    mimeType: string
    sizeBytes: number
    url: string
    createdAt: Date
    uploader?: { id: string; name: string }
  },
  currentUserId?: string
) {
  return {
    id: file.id,
    name: file.originalName,
    mimeType: file.mimeType,
    sizeBytes: file.sizeBytes,
    size: formatBytes(file.sizeBytes),
    type: detectFileCategory(file.mimeType),
    owner: file.uploaderId === currentUserId ? 'You' : file.uploader?.name || 'Member',
    ownerId: file.uploaderId,
    date: file.createdAt.toLocaleDateString('en-US', { month: 'short', day: '2-digit' }),
    createdAt: file.createdAt.toISOString(),
    url: file.url,
  }
}

export async function storeUploadedFile(params: {
  buffer: Buffer
  originalName: string
  mimeType: string
  sizeBytes: number
  uploaderId: string
  isPublic?: boolean
  folder?: string
}) {
  const isPublic = Boolean(params.isPublic)
  let storageKey = ''
  let externalUrl = ''

  if (isCloudinaryConfigured) {
    const uploaded = await new Promise<{ secure_url: string; public_id: string }>((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        {
          folder: params.folder || env.CLOUDINARY_UPLOAD_FOLDER,
          resource_type: 'auto',
          type: isPublic ? 'upload' : 'upload',
        },
        (err, result) => {
          if (err || !result) {
            reject(err || new Error('Cloudinary upload failed'))
            return
          }
          resolve({ secure_url: result.secure_url, public_id: result.public_id })
        }
      )
      stream.end(params.buffer)
    })
    storageKey = `cloudinary:${uploaded.public_id}`
    externalUrl = uploaded.secure_url
  } else {
    await fs.mkdir(LOCAL_UPLOAD_DIR, { recursive: true })
    const fileName = `${crypto.randomUUID()}${sanitizeExt(params.originalName)}`
    const fullPath = path.join(LOCAL_UPLOAD_DIR, fileName)
    await fs.writeFile(fullPath, params.buffer)
    storageKey = `local:${fileName}`
  }

  const record = await prisma.uploadedFile.create({
    data: {
      uploaderId: params.uploaderId,
      originalName: params.originalName,
      mimeType: params.mimeType,
      sizeBytes: params.sizeBytes,
      storageKey,
      url: externalUrl || 'pending',
      isPublic,
    },
    include: { uploader: { select: { id: true, name: true } } },
  })

  if (!externalUrl) {
    const localUrl = isPublic ? `/api/uploads/${record.id}/public` : `/api/uploads/${record.id}/download`
    const updated = await prisma.uploadedFile.update({
      where: { id: record.id },
      data: { url: localUrl },
      include: { uploader: { select: { id: true, name: true } } },
    })
    return updated
  }

  return record
}

export async function listAccessibleFiles(userId: string, search?: string) {
  const files = await prisma.uploadedFile.findMany({
    where: {
      AND: [
        {
          OR: [
            { uploaderId: userId },
            {
              attachments: {
                some: {
                  message: {
                    conversation: {
                      members: { some: { userId } },
                    },
                  },
                },
              },
            },
          ],
        },
        ...(search
          ? [
              {
                originalName: {
                  contains: search,
                  mode: 'insensitive' as const,
                },
              },
            ]
          : []),
      ],
    },
    include: { uploader: { select: { id: true, name: true } } },
    orderBy: { createdAt: 'desc' },
    take: 100,
  })

  return files.map((f) => formatFileRecord(f, userId))
}

export async function getAuthorizedFile(fileId: string, userId?: string) {
  const file = await prisma.uploadedFile.findUnique({
    where: { id: fileId },
    include: { uploader: { select: { id: true, name: true } } },
  })

  if (!file) {
    throw AppError.notFound('File not found')
  }

  if (file.isPublic) {
    return file
  }

  if (!userId) {
    throw AppError.unauthorized('Authentication required to access this file')
  }

  if (file.uploaderId === userId) {
    return file
  }

  const sharedInConversation = await prisma.messageAttachment.findFirst({
    where: {
      fileId: file.id,
      message: {
        conversation: {
          members: { some: { userId } },
        },
      },
    },
  })

  if (!sharedInConversation) {
    throw AppError.forbidden('You do not have permission to access this file')
  }

  return file
}

export function resolveLocalFilePath(storageKey: string): string | null {
  if (!storageKey.startsWith('local:')) return null
  const fileName = path.basename(storageKey.slice(6))
  return path.join(LOCAL_UPLOAD_DIR, fileName)
}
