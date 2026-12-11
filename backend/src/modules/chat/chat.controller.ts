import type { NextFunction, Response } from 'express'
import { getRouteParam, type AuthRequest } from '../../types'
import { sendCreated, sendSuccess } from '../../utils/apiResponse'
import * as chatService from './chat.service'

export async function listConversations(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const data = await chatService.listConversations(req.user!.id)
    sendSuccess(res, data)
  } catch (err) {
    next(err)
  }
}

export async function createConversation(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const data = await chatService.createOrGetConversation(req.user!.id, req.body)
    sendCreated(res, data)
  } catch (err) {
    next(err)
  }
}

export async function getConversation(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const data = await chatService.getConversationDetails(getRouteParam(req, 'id'), req.user!.id)
    sendSuccess(res, data)
  } catch (err) {
    next(err)
  }
}

export async function addMember(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const data = await chatService.addGroupMember(getRouteParam(req, 'id'), req.user!.id, req.body.userId)
    sendSuccess(res, data, 'Member added to group.')
  } catch (err) {
    next(err)
  }
}

export async function removeMember(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const data = await chatService.removeGroupMember(
      getRouteParam(req, 'id'),
      req.user!.id,
      getRouteParam(req, 'memberId')
    )
    sendSuccess(res, data, 'Member removed from group.')
  } catch (err) {
    next(err)
  }
}

export async function listMessages(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const before = typeof req.query.before === 'string' ? req.query.before : undefined
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : undefined
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : undefined
    const data = await chatService.listMessages(getRouteParam(req, 'id'), req.user!.id, {
      before,
      limit,
      search,
    })
    sendSuccess(res, data)
  } catch (err) {
    next(err)
  }
}

export async function sendMessage(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const data = await chatService.sendMessage(getRouteParam(req, 'id'), req.user!.id, req.body)
    sendCreated(res, data)
  } catch (err) {
    next(err)
  }
}

export async function editMessage(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const data = await chatService.editMessage(
      getRouteParam(req, 'id'),
      getRouteParam(req, 'messageId'),
      req.user!.id,
      req.body.content
    )
    sendSuccess(res, data)
  } catch (err) {
    next(err)
  }
}

export async function deleteMessage(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const data = await chatService.deleteMessage(
      getRouteParam(req, 'id'),
      getRouteParam(req, 'messageId'),
      req.user!.id
    )
    sendSuccess(res, data)
  } catch (err) {
    next(err)
  }
}

export async function markRead(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const data = await chatService.markConversationRead(getRouteParam(req, 'id'), req.user!.id)
    sendSuccess(res, data)
  } catch (err) {
    next(err)
  }
}
