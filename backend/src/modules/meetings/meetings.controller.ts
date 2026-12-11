import type { NextFunction, Response } from 'express'
import { getRouteParam, type AuthRequest } from '../../types'
import { sendCreated, sendSuccess } from '../../utils/apiResponse'
import * as service from './meetings.service'

export async function createMeeting(req: AuthRequest, res: Response, next: NextFunction) {
  try { sendCreated(res, await service.createMeeting(req.user!.id, req.body)) } catch (e) { next(e) }
}
export async function getMeeting(req: AuthRequest, res: Response, next: NextFunction) {
  try { sendSuccess(res, await service.getMeeting(getRouteParam(req, 'meetingId'), req.user!.id)) } catch (e) { next(e) }
}
export async function history(req: AuthRequest, res: Response, next: NextFunction) {
  try { sendSuccess(res, await service.history(req.user!.id)) } catch (e) { next(e) }
}
export async function joinMeeting(req: AuthRequest, res: Response, next: NextFunction) {
  try { sendSuccess(res, await service.joinMeeting(getRouteParam(req, 'meetingId'), req.user!.id)) } catch (e) { next(e) }
}
export async function leaveMeeting(req: AuthRequest, res: Response, next: NextFunction) {
  try { sendSuccess(res, await service.leaveMeeting(getRouteParam(req, 'meetingId'), req.user!.id)) } catch (e) { next(e) }
}
export async function startMeeting(req: AuthRequest, res: Response, next: NextFunction) {
  try { sendSuccess(res, await service.startMeeting(getRouteParam(req, 'meetingId'), req.user!.id)) } catch (e) { next(e) }
}
export async function endMeeting(req: AuthRequest, res: Response, next: NextFunction) {
  try { sendSuccess(res, await service.endMeeting(getRouteParam(req, 'meetingId'), req.user!.id)) } catch (e) { next(e) }
}
export async function getParticipants(req: AuthRequest, res: Response, next: NextFunction) {
  try { sendSuccess(res, await service.getParticipants(getRouteParam(req, 'meetingId'), req.user!.id)) } catch (e) { next(e) }
}
export async function getMessages(req: AuthRequest, res: Response, next: NextFunction) {
  try { sendSuccess(res, await service.getMessages(getRouteParam(req, 'meetingId'), req.user!.id)) } catch (e) { next(e) }
}
export async function updateSettings(req: AuthRequest, res: Response, next: NextFunction) {
  try { sendSuccess(res, await service.updateSettings(getRouteParam(req, 'meetingId'), req.user!.id, req.body)) } catch (e) { next(e) }
}
export async function admitParticipant(req: AuthRequest, res: Response, next: NextFunction) {
  try { sendSuccess(res, await service.admitParticipant(getRouteParam(req, 'meetingId'), req.user!.id, getRouteParam(req, 'participantId'))) } catch (e) { next(e) }
}
export async function getWaitingRoom(req: AuthRequest, res: Response, next: NextFunction) {
  try { sendSuccess(res, await service.getWaitingRoom(getRouteParam(req, 'meetingId'), req.user!.id)) } catch (e) { next(e) }
}
export async function admitAll(req: AuthRequest, res: Response, next: NextFunction) {
  try { sendSuccess(res, await service.admitAll(getRouteParam(req, 'meetingId'), req.user!.id)) } catch (e) { next(e) }
}
export async function removeParticipant(req: AuthRequest, res: Response, next: NextFunction) {
  try { sendSuccess(res, await service.removeParticipant(getRouteParam(req, 'meetingId'), req.user!.id, getRouteParam(req, 'participantId'))) } catch (e) { next(e) }
}
export async function muteParticipant(req: AuthRequest, res: Response, next: NextFunction) {
  try { sendSuccess(res, await service.muteParticipant(getRouteParam(req, 'meetingId'), req.user!.id, getRouteParam(req, 'participantId'))) } catch (e) { next(e) }
}
export async function muteAll(req: AuthRequest, res: Response, next: NextFunction) {
  try { sendSuccess(res, await service.muteAll(getRouteParam(req, 'meetingId'), req.user!.id)) } catch (e) { next(e) }
}
export async function sendInvitationEmail(req: AuthRequest, res: Response, next: NextFunction) {
  try { sendSuccess(res, await service.sendInvitationEmail(getRouteParam(req, 'meetingId'), req.user!.id, req.body?.email)) } catch (e) { next(e) }
}
