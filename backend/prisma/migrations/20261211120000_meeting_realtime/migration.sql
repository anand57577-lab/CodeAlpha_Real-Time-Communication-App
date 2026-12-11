-- Convert existing meeting lifecycle values while preserving meeting data.
ALTER TYPE "MeetingStatus" RENAME VALUE 'SCHEDULED' TO 'CREATED';
ALTER TYPE "MeetingStatus" RENAME VALUE 'LIVE' TO 'ACTIVE';

ALTER TABLE "Meeting" ALTER COLUMN "startedAt" DROP DEFAULT;
ALTER TABLE "Meeting" ALTER COLUMN "status" SET DEFAULT 'CREATED';

CREATE TABLE "MeetingFile" (
    "id" TEXT NOT NULL,
    "meetingId" TEXT NOT NULL,
    "uploadedBy" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "fileType" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "storageKey" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MeetingFile_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "MeetingFile_meetingId_createdAt_idx" ON "MeetingFile"("meetingId", "createdAt");

ALTER TABLE "MeetingFile"
ADD CONSTRAINT "MeetingFile_meetingId_fkey"
FOREIGN KEY ("meetingId") REFERENCES "Meeting"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "MeetingFile"
ADD CONSTRAINT "MeetingFile_uploadedBy_fkey"
FOREIGN KEY ("uploadedBy") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
