// Typed wrappers for the server and connection bindings (internal/app/servers.go).
import * as App from '../../../wailsjs/go/app/App'
import type { app } from '../../../wailsjs/go/models'

export type AuthMethod = 'agent' | 'key' | 'password' | 'access'

/** How Davish uses the connection. Missing and "ssh" are a full login. */
export type ServerProtocol = 'ssh' | 'sftp' | 'rdp'

/** What a saved server says, with the empty default read as SSH. */
export function serverProtocol(v: string | undefined): ServerProtocol {
  if (v === 'sftp' || v === 'rdp') return v
  return 'ssh'
}
export type ConnState = 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'failed'

/** The operating system of a server; 'unknown' until it has answered. */
export type Platform = 'linux' | 'windows' | 'darwin' | 'freebsd' | 'unknown'

/** A saved server as Go reports it: never a secret, only whether one is stored. */
export interface ServerInfo {
  id: string
  name: string
  host: string
  port: number
  user: string
  auth: AuthMethod
  keyPath?: string
  color?: string
  /** Short environment label (local, staging, prod…), tinted by `color`. */
  tag?: string
  /** The folder it is listed under in All servers (one level). */
  group?: string
  /** The user's own Markdown about the server; not for secrets. */
  notes?: string
  jumpID?: string
  /** ssh ProxyCommand: its stdin/stdout carry the connection, '' when none. */
  proxyCommand?: string
  controlPath?: string
  /** A saved Git remote (github.com…): no shell to open, so no connect. */
  gitOnly?: boolean
  /** Logo key of the system it runs, found when it connects (internal/platform/distro.go). */
  distro?: string
  /** MAC address for Wake-on-LAN, read when it connects (internal/wol). */
  mac?: string
  /** "sftp" opens only Files. "rdp" opens Remote Desktop. Missing or "ssh" is a full login. */
  protocol?: ServerProtocol
  /** Windows domain of an RDP login. Not a secret. */
  domain?: string
  hasPassword: boolean
  hasPassphrase: boolean
  state: ConnState
}

/** What the add/edit dialog sends; empty password/passphrase keeps the stored one. */
export interface ServerDraft {
  id: string
  name: string
  host: string
  port: number
  user: string
  auth: AuthMethod
  keyPath: string
  color: string
  tag: string
  group: string
  notes: string
  jumpID: string
  proxyCommand: string
  controlPath: string
  /** "ssh", "sftp" or "rdp". The backend stores "ssh" as empty. */
  protocol: ServerProtocol
  /** Windows domain of an RDP login. Not a secret. */
  domain: string
  password: string
  passphrase: string
  /** The saved login picked in the form (ADR 0045); its secret is copied on save. */
  credentialID?: string
}

function info(v: app.ServerView): ServerInfo {
  return {
    ...v,
    auth: v.auth as AuthMethod,
    state: v.state as ConnState,
    protocol: serverProtocol(v.protocol),
  }
}

/** Whether this device can send Wake-on-LAN (not an iPhone). */
export const wakeAvailable = (): Promise<boolean> => App.WakeAvailable()
/** Sends Wake-on-LAN for the server from this device; resolves to its MAC. */
export const serverWake = (id: string): Promise<string> => App.ServerWake(id)

/** A QR code (PNG data URL) moving these servers to the phone app (internal/handoff). */
export const handoffCode = (ids: string[]): Promise<string> => App.HandoffCode(ids)
/** Saves the servers of a scanned code (base64); resolves to those added. */
export async function handoffImport(data: string): Promise<ServerInfo[]> {
  return (await App.HandoffImport(data)).map(info)
}

export async function listServers(): Promise<ServerInfo[]> {
  return (await App.ListServers()).map(info)
}

/**
 * A draft that changes nothing: the server's own fields, with the empty secrets
 * the form sends when the stored ones are to be kept. Editing one thing — the
 * group, the colour — should not mean retyping a password or reconnecting.
 */
export function draftFrom(s: ServerInfo): ServerDraft {
  return {
    id: s.id,
    name: s.name,
    host: s.host,
    port: s.port,
    user: s.user,
    auth: s.auth,
    keyPath: s.keyPath ?? '~/.ssh/id_ed25519',
    color: s.color ?? '',
    tag: s.tag ?? '',
    group: s.group ?? '',
    notes: s.notes ?? '',
    jumpID: s.jumpID ?? '',
    proxyCommand: s.proxyCommand ?? '',
    controlPath: s.controlPath ?? '',
    protocol: s.protocol === 'sftp' || s.protocol === 'rdp' ? s.protocol : 'ssh',
    domain: s.domain ?? '',
    password: '',
    passphrase: '',
    credentialID: '',
  }
}

export async function saveServer(draft: ServerDraft): Promise<ServerInfo> {
  return info(await App.SaveServer(draft as app.ServerInput))
}

/** A concrete Host from ~/.ssh/config, as the import dialog lists it. */
export interface ConfigHost {
  alias: string
  hostName: string
  user: string
  port: number
  identityFile?: string
  proxyJump?: string
  proxyCommand?: string
  /** Found only in ~/.ssh/known_hosts: a name ssh has connected to (#283). */
  knownHosts?: boolean
  /** A Git remote (github.com, gitlab.com…): no shell to open, not a server. */
  gitOnly?: boolean
  exists: boolean
}

export const listConfigHosts = (): Promise<ConfigHost[]> => App.SSHConfigHosts()

export async function importConfigHosts(aliases: string[]): Promise<ServerInfo[]> {
  return (await App.ImportSSHHosts(aliases)).map(info)
}

/** Why an inventory host is skipped, or what of it is left out (internal/ansibleinv). */
export interface InventoryIssue {
  code: 'connection' | 'jinja' | 'vault' | 'port' | 'range' | 'password' | 'sshArgs'
  /** The variable or value concerned; never a secret. */
  detail?: string
}

/** A host of an Ansible inventory, as the import dialog lists it. */
export interface InventoryHost {
  name: string
  groups: string[]
  address: string
  user: string
  port: number
  keyFile?: string
  proxyJump?: string
  notes?: InventoryIssue[]
  exists: boolean
}

export interface InventorySkipped {
  name: string
  groups: string[]
  issue: InventoryIssue
}

export interface InventoryListing {
  path: string
  hosts: InventoryHost[]
  skipped: InventorySkipped[]
  groups: string[]
}

/** The inventory Ansible would use on this machine, '' when none. */
export const defaultInventory = (): Promise<string> => App.AnsibleDefaultInventory()

/** Asks for an inventory file; '' when canceled. */
export const pickInventory = (title: string): Promise<string> => App.AnsiblePickInventory(title)

export const listInventory = async (path: string): Promise<InventoryListing> =>
  (await App.AnsibleInventoryHosts(path)) as InventoryListing

export async function importInventoryHosts(path: string, names: string[]): Promise<ServerInfo[]> {
  return (await App.ImportAnsibleHosts(path, names)).map(info)
}

export const deleteServer = (id: string): Promise<void> => App.DeleteServer(id)
export const reorderServers = (ids: string[]): Promise<void> => App.ReorderServers(ids)
export const connect = (id: string): Promise<void> => App.Connect(id)

/** What a server's proxy command will run, for the user to confirm (ADR 0031). */
export interface ProxyPlan {
  /** The line the shell gets, tokens expanded. */
  command: string
  /** What a confirmation covers: a command that changed is asked about again. */
  hash: string
}

export const serverProxyPlan = (id: string): Promise<ProxyPlan> => App.ServerProxyPlan(id)
export const confirmServerProxy = (id: string, hash: string): Promise<void> =>
  App.ConfirmServerProxy(id, hash)
export const disconnect = (id: string): Promise<void> => App.Disconnect(id)

/**
 * Checks every connection at once and reconnects the ones that no longer
 * answer; a phone calls it when its network changes.
 */
export const probeConnections = (): Promise<void> => App.ProbeConnections()

/** Opens the server in the system Remote Desktop client. The password stays in the keychain. */
export const launchRDP = (id: string): Promise<void> => App.LaunchRDP(id)
export const acceptHostKey = (id: string, fingerprint: string): Promise<void> =>
  App.AcceptHostKey(id, fingerprint)
