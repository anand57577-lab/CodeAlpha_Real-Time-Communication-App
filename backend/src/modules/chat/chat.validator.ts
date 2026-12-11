import { z } from 'zod'

export const createConversationSchema = z
  .object({
    type: z.enum(['DIRECT', 'GROUP']).default('DIRECT'),
    participantId: z.string().min(1).optional(),
    title: z.string().trim().min(2).max(80).optional(),
    memberIds: z.array(z.string().min(1)).max(50).optional(),
  })
  .refine(
    (data) => {
      if (data.type === 'DIRECT') return Boolean(data.participantId)
      return Boolean(data.title && data.memberIds && data.memberIds.length > 0)
    },
    {
      message: 'Direct conversations require participantId; group conversations require title and memberIds',
    }
  )

export const sendMessageSchema = z
  .object({
    content: z.string().trim().max(4000).default(''),
    type: z.enum(['TEXT', 'IMAGE', 'FILE']).default('TEXT'),
    replyToId: z.string().min(1).optional(),
    attachments: z
      .array(
        z.object({
          fileId: z.string().optional(),
          fileName: z.string().min(1).max(255),
          mimeType: z.string().min(1).max(120),
          sizeBytes: z.number().int().nonnegative(),
          url: z.string().min(1),
        })
      )
      .max(5)
      .optional(),
  })
  .refine((d) => d.content.length > 0 || (d.attachments && d.attachments.length > 0), {
    message: 'Message must contain text or at least one attachment',
  })

export const editMessageSchema = z.object({
  content: z.string().trim().min(1, 'Message text cannot be empty').max(4000),
})

export const addMemberSchema = z.object({
  userId: z.string().min(1),
})
