import {
  downloadMediaMessage,
  generateMessageIDV2,
  normalizeMessageContent,
  type AnyMessageContent,
  type WAMessage,
  type WASocket,
  type proto,
} from 'baileys';
import { pino } from 'pino';
import { userId, type Attachment, type IncomingMessage, type Outgoing } from '../core/message.js';

export const silent = pino({ level: 'silent' });

const MEDIA = {
  imageMessage: 'image',
  videoMessage: 'video',
  audioMessage: 'audio',
  documentMessage: 'document',
  stickerMessage: 'sticker',
} as const;

/** Envia mensagens e lembra os IDs, para o bot nunca reagir ao que ele mesmo escreveu. */
export function createSender(socket: () => WASocket) {
  const sent = new Set<string>();

  return {
    isOwn: (id: string): boolean => sent.has(id),
    async send(chatId: string, content: Outgoing, quoted?: WAMessage): Promise<void> {
      const messageId = generateMessageIDV2(socket().user?.id);
      sent.add(messageId);
      if (sent.size > 500) sent.delete(sent.values().next().value!);
      await socket().sendMessage(chatId, toBaileys(content), { messageId, ...(quoted && { quoted }) });
    },
  };
}

export type Sender = ReturnType<typeof createSender>;

function toBaileys(content: Outgoing): AnyMessageContent {
  if (typeof content === 'string') return { text: content };
  if ('audio' in content) {
    const voice = content.voice ?? false;
    return { audio: content.audio, ptt: voice, mimetype: voice ? 'audio/ogg; codecs=opus' : 'audio/mp4' };
  }
  return content as AnyMessageContent;
}

function textOf(content: proto.IMessage | undefined): string {
  return (
    content?.conversation ??
    content?.extendedTextMessage?.text ??
    content?.imageMessage?.caption ??
    content?.videoMessage?.caption ??
    content?.documentMessage?.caption ??
    ''
  );
}

function attachmentOf(socket: WASocket, raw: WAMessage, maxBytes: number): Attachment | undefined {
  const content = normalizeMessageContent(raw.message);
  const key = (Object.keys(MEDIA) as (keyof typeof MEDIA)[]).find((name) => content?.[name]);
  if (!key) return undefined;

  const media = content![key]!;
  const size = Number(media.fileLength ?? 0);
  return {
    type: MEDIA[key],
    mimetype: media.mimetype ?? 'application/octet-stream',
    size,
    async download() {
      if (size > maxBytes) throw new Error('Arquivo maior que o limite configurado.');
      const data = await downloadMediaMessage(raw, 'buffer', {}, {
        logger: silent,
        reuploadRequest: socket.updateMediaMessage,
      });
      // O tamanho informado vem do remetente, por isso o resultado também é conferido.
      if (data.length > maxBytes) throw new Error('Arquivo maior que o limite configurado.');
      return data;
    },
  };
}

export function toMessage(
  socket: WASocket,
  sender: Sender,
  raw: WAMessage,
  maxBytes: number,
): IncomingMessage | null {
  const { key } = raw;
  const chatId = key.remoteJid;
  if (!chatId || !key.id || chatId === 'status@broadcast' || sender.isOwn(key.id)) return null;

  const content = normalizeMessageContent(raw.message);
  const text = textOf(content);
  const attachment = attachmentOf(socket, raw, maxBytes);
  if (!text && !attachment) return null;

  const isGroup = chatId.endsWith('@g.us');
  const fromMe = Boolean(key.fromMe);
  const jids = fromMe
    ? [socket.user?.id, socket.user?.lid]
    : isGroup
      ? [key.participant, key.participantAlt]
      : [chatId, key.remoteJidAlt];
  const known = jids.filter((jid): jid is string => Boolean(jid));

  const info = content?.extendedTextMessage?.contextInfo ??
    content?.imageMessage?.contextInfo ??
    content?.videoMessage?.contextInfo ??
    content?.stickerMessage?.contextInfo ??
    content?.documentMessage?.contextInfo ??
    content?.audioMessage?.contextInfo;

  const message: IncomingMessage = {
    id: key.id,
    chatId,
    senderJid: known[0] ?? chatId,
    senderIds: [...new Set(known.map(userId))],
    senderName: raw.pushName ?? '',
    isGroup,
    fromMe,
    text,
    mentions: info?.mentionedJid ?? [],
    reply: (body) => sender.send(chatId, body, raw),
    async react(emoji) {
      await socket.sendMessage(chatId, { react: { text: emoji, key } });
    },
  };
  if (attachment) message.attachment = attachment;

  if (info?.quotedMessage) {
    const quotedRaw: WAMessage = {
      key: { remoteJid: chatId, id: info.stanzaId ?? '', participant: info.participant ?? null },
      message: info.quotedMessage,
    };
    const media = attachmentOf(socket, quotedRaw, maxBytes);
    message.quoted = {
      senderJid: info.participant ?? chatId,
      text: textOf(normalizeMessageContent(info.quotedMessage)),
      ...(media && { attachment: media }),
    };
  }
  return message;
}
