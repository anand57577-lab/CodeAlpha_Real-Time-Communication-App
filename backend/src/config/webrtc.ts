import { env } from './env'

export type IceServerConfig = {
  urls: string | string[]
  username?: string
  credential?: string
}

export function getIceServers(): IceServerConfig[] {
  const servers: IceServerConfig[] = []
  if (env.STUN_URL) {
    servers.push({ urls: env.STUN_URL })
  }
  if (env.TURN_URL) {
    servers.push({
      urls: env.TURN_URL,
      ...(env.TURN_USERNAME ? { username: env.TURN_USERNAME } : {}),
      ...(env.TURN_CREDENTIAL ? { credential: env.TURN_CREDENTIAL } : {}),
    })
  }
  return servers
}
