import { DisconnectReason, fetchLatestBaileysVersion, makeWASocket, useMultiFileAuthState, type WASocket } from 'baileys';
import qrcode from 'qrcode-terminal';
import type { Context, Plugin } from '../core/kernel.js';
import { userId, type ChatClient } from '../core/message.js';
import { createSender, silent, toMessage } from '../whatsapp/message.js';

export function whatsappPlugin(): Plugin & { client: ChatClient } {
  let socket: WASocket | undefined;
  let retry: NodeJS.Timeout | undefined;
  let stopped = false;

  const connected = (): WASocket => {
    if (!socket) throw new Error('WhatsApp ainda não conectado.');
    return socket;
  };
  const sender = createSender(connected);

  const client: ChatClient = {
    send: (chatId, content) => sender.send(chatId, content),
    async group(chatId) {
      const metadata = await connected().groupMetadata(chatId);
      const own = [connected().user?.id, connected().user?.lid].flatMap((jid) => (jid ? [userId(jid)] : []));
      const members = metadata.participants.map((member) => ({
        jid: member.id,
        ids: [member.id, member.phoneNumber, member.lid].flatMap((jid) => (jid ? [userId(jid)] : [])),
        isAdmin: Boolean(member.admin),
      }));
      const botIsAdmin = members.some((m) => m.isAdmin && m.ids.some((id) => own.includes(id)));
      return { name: metadata.subject, members, botIsAdmin };
    },
    async updateMembers(chatId, jids, action) {
      await connected().groupParticipantsUpdate(chatId, jids, action);
    },
  };

  async function connect(context: Context): Promise<void> {
    const { config, events, logger } = context;
    const { state, saveCreds } = await useMultiFileAuthState('auth');
    const { version } = await fetchLatestBaileysVersion();
    const current = makeWASocket({ auth: state, version, logger: silent });
    socket = current;
    let codeRequested = false;

    current.ev.on('creds.update', () => {
      saveCreds().catch((error: unknown) => logger.error('Falha ao salvar a sessão', error));
    });

    current.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
      if (qr && !config.pairingPhone) qrcode.generate(qr, { small: true });
      if (qr && config.pairingPhone && !codeRequested) {
        codeRequested = true;
        current
          .requestPairingCode(config.pairingPhone)
          .then((code) => logger.info(`Código de pareamento: ${code}`))
          .catch((error: unknown) => logger.error('Falha ao pedir o código', error));
      }
      if (connection === 'open') logger.info(`${config.botName} conectada`);
      if (connection === 'close' && !stopped) {
        const status = (lastDisconnect?.error as { output?: { statusCode?: number } } | undefined)?.output?.statusCode;
        if (status === DisconnectReason.loggedOut) {
          logger.error('Sessão encerrada. Apague a pasta "auth" e pareie de novo.');
          return;
        }
        logger.info(`Conexão fechada (código ${status ?? 'desconhecido'})`);
        reconnect(context);
      }
    });

    // "notify" são mensagens novas, inclusive as digitadas no próprio celular.
    current.ev.on('messages.upsert', ({ messages, type }) => {
      if (type !== 'notify') return;
      for (const raw of messages) {
        const message = toMessage(current, sender, raw, config.maxMediaMB * 1024 * 1024);
        if (message) void events.emit('message', message);
      }
    });
  }

  function reconnect(context: Context): void {
    context.logger.info('Reconectando em 3 segundos');
    retry = setTimeout(() => {
      connect(context).catch((error: unknown) => {
        context.logger.error('Falha ao conectar', error);
        reconnect(context);
      });
    }, 3000);
  }

  return {
    name: 'whatsapp',
    dependencies: ['commands'],
    client,
    async start(context) {
      stopped = false;
      await connect(context);
    },
    stop() {
      stopped = true;
      clearTimeout(retry);
      socket?.end(undefined);
    },
  };
}
