/** Contratos entre os comandos e a plataforma de mensagens. Nada aqui depende do Baileys. */

export type Source = Buffer | { url: string };

export type Outgoing =
  | string
  | { text: string; mentions?: string[] }
  | { image: Source; caption?: string }
  | { video: Source; caption?: string }
  | { audio: Source; voice?: boolean }
  | { sticker: Source }
  | { document: Source; fileName: string; mimetype: string };

export interface Attachment {
  type: 'image' | 'video' | 'audio' | 'document' | 'sticker';
  mimetype: string;
  /** Tamanho em bytes informado pelo remetente. */
  size: number;
  /** Falha se o arquivo passar de `maxMediaMB`. */
  download(): Promise<Buffer>;
}

export interface QuotedMessage {
  senderJid: string;
  text: string;
  attachment?: Attachment;
}

export interface IncomingMessage {
  id: string;
  chatId: string;
  /** Endereço de quem enviou, para menções e ações de grupo. */
  senderJid: string;
  /** Número e LID de quem enviou, só dígitos. */
  senderIds: string[];
  senderName: string;
  isGroup: boolean;
  /** `true` quando foi escrita pelo próprio número do bot. */
  fromMe: boolean;
  text: string;
  mentions: string[];
  attachment?: Attachment;
  quoted?: QuotedMessage;
  reply(content: Outgoing): Promise<void>;
  react(emoji: string): Promise<void>;
}

export interface Group {
  name: string;
  members: { jid: string; ids: string[]; isAdmin: boolean }[];
  botIsAdmin: boolean;
}

export type MemberAction = 'add' | 'remove' | 'promote' | 'demote';

/** Ações que não dependem de uma mensagem recebida. */
export interface ChatClient {
  send(chatId: string, content: Outgoing): Promise<void>;
  group(chatId: string): Promise<Group>;
  updateMembers(chatId: string, jids: string[], action: MemberAction): Promise<void>;
}

/** "5511999999999:3@s.whatsapp.net" vira "5511999999999". */
export const userId = (jid: string): string => jid.split('@')[0]!.split(':')[0]!;
