import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import {
  buildConsultationNotes,
  generateDeterministicReply,
} from './chat-engine';
import { ChatKnowledgeLoaderService } from './chat-knowledge-loader.service';
import { ChatLlmService } from './chat-llm.service';
import { normalizeQuickReplies, stripMarkdownForChatBubble } from './chat-policy';
import type { ChatRequestDto } from './dto/chat-request.dto';
import type { ChatHistoryItem, ChatResponsePayload } from './chat.types';

const VALID_VN_PHONE = /^0(?:[35789]\d{8}|2\d{9})$/;

@Injectable()
export class ChatService {
  private readonly logger = new Logger(ChatService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly knowledgeLoader: ChatKnowledgeLoaderService,
    private readonly llmService: ChatLlmService,
  ) {}

  async respond(dto: ChatRequestDto): Promise<ChatResponsePayload> {
    const snapshot = await this.knowledgeLoader.getSnapshot();
    const history: ChatHistoryItem[] = dto.messages
      .slice(-16)
      .map((item) => ({
        role: item.role,
        content: item.content.trim(),
      }))
      .filter((item, idx, arr) => item.content.length > 0 || (idx === arr.length - 1 && Boolean(dto.image)));

    if (history.length === 0) {
      history.push({ role: 'user', content: dto.image ? 'Ảnh thiết bị của tôi' : '' });
    }

    let deterministic = generateDeterministicReply({
      history,
      session: dto.session,
      pagePath: dto.pagePath,
      hasImage: Boolean(dto.image),
      snapshot,
    });

    let consultationSaved = false;
    let consultationSaveError = false;

    if (
      deterministic.shouldSubmitConsultation &&
      deterministic.session.customerName &&
      deterministic.session.customerPhone &&
      VALID_VN_PHONE.test(deterministic.session.customerPhone) &&
      deterministic.session.customerPhone !== snapshot.phone
    ) {
      const notes = buildConsultationNotes(
        deterministic.session,
        history,
        snapshot,
        dto.pagePath,
      );
      try {
        await this.prisma.consultationRequest.create({
          data: {
            customerName: deterministic.session.customerName.slice(0, 100),
            customerPhone: deterministic.session.customerPhone,
            notes,
          },
          select: { id: true },
        });
        consultationSaved = true;
      } catch (error) {
        consultationSaveError = true;
        this.logger.warn(
          `Failed to persist chat consultation request (${error instanceof Error ? error.message : 'unknown error'}).`,
        );
      }

      deterministic = generateDeterministicReply({
        history,
        session: dto.session,
        pagePath: dto.pagePath,
        hasImage: Boolean(dto.image),
        snapshot,
        consultationAlreadySavedNow: consultationSaved,
        consultationSaveError,
      });
    }

    // Attempt real multimodal LLM if configured, with transparent fallback to hybrid-local engine
    if (this.llmService.isEnabled()) {
      const llmResult = await this.llmService.generate({
        history,
        image: dto.image,
        pagePath: dto.pagePath,
        session: deterministic.session,
        snapshot,
        safetyAlert: deterministic.safetyAlert,
        matchedErrorCode: deterministic.signals.errorCodeMatch?.entry,
        consultationSavedNow: consultationSaved,
        consultationSaveError,
        fallbackQuickReplies: deterministic.quickReplies,
      });

      if (llmResult) {
        return {
          reply: stripMarkdownForChatBubble(llmResult.reply),
          quickReplies: normalizeQuickReplies(llmResult.quickReplies, deterministic.quickReplies),
          session: deterministic.session,
          consultationSaved,
          meta: {
            engine: 'llm',
            provider: llmResult.provider,
            safetyAlert: deterministic.safetyAlert,
            matchedServiceSlug: deterministic.matchedServiceSlug,
            matchedErrorCode: deterministic.matchedErrorCode,
          },
        };
      }
    }

    return {
      reply: stripMarkdownForChatBubble(deterministic.reply),
      quickReplies: normalizeQuickReplies(deterministic.quickReplies),
      session: deterministic.session,
      consultationSaved,
      meta: {
        engine: 'hybrid-local',
        safetyAlert: deterministic.safetyAlert,
        matchedServiceSlug: deterministic.matchedServiceSlug,
        matchedErrorCode: deterministic.matchedErrorCode,
      },
    };
  }
}
