import { z } from 'zod'

export const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  jobTitle: z.string().trim().max(80).nullable().optional(),
  bio: z.string().trim().max(400).nullable().optional(),
  phone: z.string().trim().max(30).nullable().optional(),
  preferences: z
    .object({
      darkMeetingMode: z.boolean().optional(),
      notifyMessages: z.boolean().optional(),
      notifyMeetings: z.boolean().optional(),
      notifyContacts: z.boolean().optional(),
      preferredCameraId: z.string().max(200).nullable().optional(),
      preferredMicId: z.string().max(200).nullable().optional(),
    })
    .optional(),
})
