export const SOCKET_EVENTS = {
  // Presence
  USER_ONLINE: 'user:online',
  USER_OFFLINE: 'user:offline',
  USER_PRESENCE_UPDATE: 'user:presence:update',

  // Chat
  CHAT_JOIN: 'chat:join',
  CHAT_LEAVE: 'chat:leave',
  MESSAGE_SEND: 'message:send',
  MESSAGE_NEW: 'message:new',
  MESSAGE_EDIT: 'message:edit',
  MESSAGE_DELETE: 'message:delete',
  MESSAGE_READ: 'message:read',
  MESSAGE_TYPING: 'message:typing',
  MESSAGE_STOP_TYPING: 'message:stop-typing',

  // Meeting Lifecycle
  MEETING_CREATE: 'meeting:create',
  MEETING_JOIN: 'meeting:join',
  MEETING_LEAVE: 'meeting:leave',
  MEETING_STARTED: 'meeting:started',
  MEETING_ENDED: 'meeting:ended',
  MEETING_PARTICIPANT_JOINED: 'meeting:participant:joined',
  MEETING_PARTICIPANT_LEFT: 'meeting:participant:left',

  // WebRTC Signaling
  RTC_OFFER: 'rtc:offer',
  RTC_ANSWER: 'rtc:answer',
  RTC_ICE_CANDIDATE: 'rtc:ice-candidate',
  RTC_RENEGOTIATE: 'rtc:renegotiate',

  // Host Controls
  MEETING_PARTICIPANT_MUTE: 'meeting:participant:mute',
  MEETING_PARTICIPANT_UNMUTE_REQUEST: 'meeting:participant:unmute-request',
  MEETING_PARTICIPANT_VIDEO_DISABLE: 'meeting:participant:video-disable',
  MEETING_PARTICIPANT_REMOVE: 'meeting:participant:remove',
  MEETING_PARTICIPANT_BAN: 'meeting:participant:ban',
  MEETING_PARTICIPANT_UNBAN: 'meeting:participant:unban',
  MEETING_ROLE_UPDATE: 'meeting:role:update',
  MEETING_HOST_TRANSFER: 'meeting:host:transfer',
  MEETING_LOCK: 'meeting:lock',
  MEETING_UNLOCK: 'meeting:unlock',

  // Waiting Room
  WAITING_ROOM_JOIN: 'waiting-room:join',
  WAITING_ROOM_ADMIT: 'waiting-room:admit',
  WAITING_ROOM_REJECT: 'waiting-room:reject',
  WAITING_ROOM_UPDATE: 'waiting-room:update',

  // Meeting Permissions
  PERMISSION_UPDATE: 'permission:update',
  PERMISSION_CHANGED: 'permission:changed',

  // Screen Sharing
  SCREEN_START: 'screen:start',
  SCREEN_STOP: 'screen:stop',

  // Whiteboard
  WHITEBOARD_JOIN: 'whiteboard:join',
  WHITEBOARD_DRAW: 'whiteboard:draw',
  WHITEBOARD_ERASE: 'whiteboard:erase',
  WHITEBOARD_CLEAR: 'whiteboard:clear',
  WHITEBOARD_UNDO: 'whiteboard:undo',
  WHITEBOARD_REDO: 'whiteboard:redo',

  // Meeting Chat
  MEETING_CHAT_SEND: 'meeting-chat:send',
  MEETING_CHAT_NEW: 'meeting-chat:new',
  MEETING_CHAT_TYPING: 'meeting-chat:typing',
  MEETING_CHAT_PRIVATE: 'meeting-chat:private',
  MEETING_CHAT_ANNOUNCEMENT: 'meeting-chat:announcement',

  // Participant Interactions
  PARTICIPANT_RAISE_HAND: 'participant:raise-hand',
  PARTICIPANT_LOWER_HAND: 'participant:lower-hand',
  PARTICIPANT_REACTION: 'participant:reaction',
  PARTICIPANT_ACTIVE_SPEAKER: 'participant:active-speaker',
  PARTICIPANT_MEDIA_STATE: 'participant:media-state',
} as const
