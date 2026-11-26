import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ChatKnowledgeLoaderService } from '../src/modules/chat/chat-knowledge-loader.service';
import { ChatLlmService } from '../src/modules/chat/chat-llm.service';
import {
  findPolicyViolation,
  normalizeQuickReplies,
  stripMarkdownForChatBubble,
} from '../src/modules/chat/chat-policy';
import { ChatService } from '../src/modules/chat/chat.service';
import { ChatRequestDto } from '../src/modules/chat/dto/chat-request.dto';
import type { PrismaService } from '../src/prisma/prisma.service';

function createMockPrisma(overrides?: {
  createConsultation?: jest.Mock;
  failDbReads?: boolean;
}) {
  const createConsultation =
    overrides?.createConsultation ?? jest.fn().mockResolvedValue({ id: 'cons-1' });
  const readReject = () => Promise.reject(new Error('DB offline'));

  return {
    service: {
      findMany: overrides?.failDbReads ? jest.fn(readReject) : jest.fn().mockResolvedValue([]),
    },
    location: {
      findMany: overrides?.failDbReads ? jest.fn(readReject) : jest.fn().mockResolvedValue([]),
    },
    fAQ: {
      findMany: overrides?.failDbReads ? jest.fn(readReject) : jest.fn().mockResolvedValue([]),
    },
    blogPost: {
      findMany: overrides?.failDbReads ? jest.fn(readReject) : jest.fn().mockResolvedValue([]),
    },
    setting: {
      findUnique: overrides?.failDbReads ? jest.fn(readReject) : jest.fn().mockResolvedValue(null),
    },
    consultationRequest: {
      create: createConsultation,
    },
  } as unknown as PrismaService & {
    consultationRequest: { create: jest.Mock };
  };
}

function createService(env: Record<string, string | undefined> = {}, prisma = createMockPrisma()) {
  const configService = new ConfigService(env);
  const loader = new ChatKnowledgeLoaderService(prisma);
  const llm = new ChatLlmService(configService);
  const service = new ChatService(prisma, loader, llm);
  return { service, prisma, llm };
}

describe('ChatModule (AI Consultation Upgrade)', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('DTO ValidationPipe compatibility', () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    });

    it('accepts valid multi-turn payload with image, pagePath, and session', async () => {
      const payload = {
        messages: [
          { role: 'assistant', content: 'Chào bạn' },
          { role: 'user', content: 'Máy lạnh Daikin báo lỗi U4' },
        ],
        image: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
        pagePath: '/services/sua-may-lanh',
        session: {
          device: 'ac',
          serviceSlug: 'sua-may-lanh',
          brand: 'Daikin',
          symptoms: ['no-cooling'],
          district: 'Ninh Kiều',
          roomAreaM2: 18,
          diagnosticStep: 'ac-airflow',
          consultationSubmitted: false,
        },
      };

      const transformed = await pipe.transform(payload, {
        type: 'body',
        metatype: ChatRequestDto,
      });

      expect(transformed).toBeInstanceOf(ChatRequestDto);
      expect(transformed.messages).toHaveLength(2);
      expect(transformed.session?.brand).toBe('Daikin');
    });

    it('rejects non-whitelisted properties and invalid image MIME types', async () => {
      await expect(
        pipe.transform(
          {
            messages: [{ role: 'user', content: 'Xin chào' }],
            unexpectedKey: 'hack',
          },
          { type: 'body', metatype: ChatRequestDto },
        ),
      ).rejects.toThrow();

      await expect(
        pipe.transform(
          {
            messages: [{ role: 'user', content: 'Ảnh' }],
            image: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
          },
          { type: 'body', metatype: ChatRequestDto },
        ),
      ).rejects.toThrow();
    });
  });

  describe('Safety emergency triage', () => {
    it('immediately triggers electrical fire safety guidance', async () => {
      const { service } = createService();
      const res = await service.respond({
        messages: [{ role: 'user', content: 'Máy lạnh bốc mùi khét và có tia lửa ở ổ cắm' }],
      });

      expect(res.meta.safetyAlert).toBe(true);
      expect(res.reply).toMatch(/ngắt CB|cầu dao/i);
      expect(res.reply).toMatch(/0939 370 109/);
      expect(res.quickReplies).toHaveLength(2);
    });

    it('warns against resetting tripped ELCB on bathroom water heaters', async () => {
      const { service } = createService();
      const res = await service.respond({
        messages: [{ role: 'user', content: 'Máy nước nóng tắm bị nhảy chống giật ELCB có nên bấm reset bật lại không?' }],
      });

      expect(res.meta.safetyAlert).toBe(true);
      expect(res.reply).toMatch(/KHÔNG bấm reset|không nên|ngắt nguồn/i);
      expect(res.session.device).toBe('water-heater');
    });
  });

  describe('Error-code intelligence & disambiguation', () => {
    it('identifies Daikin AC error U4 accurately', async () => {
      const { service } = createService();
      const res = await service.respond({
        messages: [{ role: 'user', content: 'Máy lạnh Daikin nhà mình báo lỗi U4' }],
      });

      expect(res.meta.matchedErrorCode).toBe('U4');
      expect(res.session.brand).toBe('Daikin');
      expect(res.reply).toMatch(/giao tiếp|dàn lạnh và dàn nóng/i);
      expect(findPolicyViolation(res.reply)).toBeNull();
    });

    it('recognizes LG washer CL as Child Lock instead of hardware failure', async () => {
      const { service } = createService();
      const res = await service.respond({
        messages: [{ role: 'user', content: 'Máy giặt LG hiện chữ CL không bấm được' }],
      });

      expect(res.meta.matchedErrorCode).toBe('CL');
      expect(res.reply).toMatch(/Khóa trẻ em|Child Lock/i);
    });

    it('distinguishes LG AC CH38 vs Electrolux washer E20 vs LG fridge Er FF', async () => {
      const { service } = createService();

      const acRes = await service.respond({
        messages: [{ role: 'user', content: 'Máy lạnh LG báo CH38' }],
      });
      expect(acRes.meta.matchedErrorCode).toBe('CH38');
      expect(acRes.reply).toMatch(/gas|môi chất/i);

      const washerRes = await service.respond({
        messages: [{ role: 'user', content: 'Máy giặt Electrolux báo lỗi E20' }],
      });
      expect(washerRes.meta.matchedErrorCode).toBe('E20');
      expect(washerRes.reply).toMatch(/xả|bơm xả/i);

      const fridgeRes = await service.respond({
        messages: [{ role: 'user', content: 'Tủ lạnh LG hiện Er FF' }],
      });
      expect(fridgeRes.meta.matchedErrorCode).toBe('ER FF');
      expect(fridgeRes.reply).toMatch(/quạt gió ngăn đông/i);
    });

    it('does not falsely match error codes on normal Vietnamese phrases', async () => {
      const { service } = createService();
      const res = await service.respond({
        messages: [{ role: 'user', content: 'Máy giặt 9kg bị hỏng không vắt được' }],
      });

      expect(res.meta.matchedErrorCode).toBeUndefined();
      expect(res.session.device).toBe('washer');
      expect(res.session.diagnosticStep).toBe('washer-drain-check');
    });
  });

  describe('Multi-turn diagnostic flows & memory', () => {
    it('walks through 3-turn AC cooling diagnosis and remembers brand + area', async () => {
      const { service } = createService();

      const turn1 = await service.respond({
        messages: [{ role: 'user', content: 'ml Daikin ko mat o Ninh Kieu' }],
      });
      expect(turn1.session.device).toBe('ac');
      expect(turn1.session.brand).toBe('Daikin');
      expect(turn1.session.district).toBe('Ninh Kiều');
      expect(turn1.session.diagnosticStep).toBe('ac-airflow');
      expect(turn1.reply).toMatch(/gió thổi ra/i);
      expect(turn1.reply).toMatch(/Ninh Kiều/);

      const turn2 = await service.respond({
        messages: [
          { role: 'user', content: 'ml Daikin ko mat o Ninh Kieu' },
          { role: 'assistant', content: turn1.reply },
          { role: 'user', content: 'Có gió, không mát' },
        ],
        session: turn1.session,
      });
      expect(turn2.session.diagnosticStep).toBe('ac-outdoor');
      expect(turn2.reply).toMatch(/Cool/i);
      expect(turn2.reply).toMatch(/dàn nóng/i);

      const turn3 = await service.respond({
        messages: [
          { role: 'user', content: 'ml Daikin ko mat o Ninh Kieu' },
          { role: 'assistant', content: turn1.reply },
          { role: 'user', content: 'Có gió, không mát' },
          { role: 'assistant', content: turn2.reply },
          { role: 'user', content: 'Dàn nóng không chạy' },
        ],
        session: turn2.session,
      });
      expect(turn3.session.diagnosticStep).toBe('idle');
      expect(turn3.reply).toMatch(/tụ khởi động|bo mạch|nguồn cấp/i);
    });

    it('handles multi-turn fridge compartment diagnosis', async () => {
      const { service } = createService();
      const turn1 = await service.respond({
        messages: [{ role: 'user', content: 'Tủ lạnh nhà mình yếu lạnh' }],
      });
      expect(turn1.session.diagnosticStep).toBe('fridge-compartments');

      const turn2 = await service.respond({
        messages: [
          { role: 'user', content: 'Tủ lạnh nhà mình yếu lạnh' },
          { role: 'assistant', content: turn1.reply },
          { role: 'user', content: 'Ngăn đông vẫn đông, ngăn mát yếu' },
        ],
        session: turn1.session,
      });
      expect(turn2.reply).toMatch(/khe thổi gió|xả đá|quạt gió/i);
    });

    it('recommends AC horsepower from room area and uses pagePath context', async () => {
      const { service } = createService();
      const sizing = await service.respond({
        messages: [{ role: 'user', content: 'Phòng 18m2 lắp mấy ngựa vậy bạn?' }],
      });
      expect(sizing.reply).toMatch(/1\.5 HP/);
      expect(findPolicyViolation(sizing.reply)).toBeNull();

      const pageCtx = await service.respond({
        messages: [{ role: 'user', content: 'Quy trình làm sao vậy bạn?' }],
        pagePath: '/services/sua-tu-lanh',
      });
      expect(pageCtx.session.serviceSlug).toBe('sua-tu-lanh');
      expect(pageCtx.reply).toMatch(/tủ lạnh/i);
    });

    it('clarifies out-of-area cities politely while confirming Cần Thơ coverage', async () => {
      const { service } = createService();
      const outRes = await service.respond({
        messages: [{ role: 'user', content: 'Ở TP.HCM bên mình có qua sửa không?' }],
      });
      expect(outRes.reply).toMatch(/Cần Thơ/);
      expect(outRes.reply).toMatch(/TP\.HCM/);

      const scheduledRes = await service.respond({
        messages: [{ role: 'user', content: 'Nhà ở Phong Điền có làm cuối tuần không?' }],
      });
      expect(scheduledRes.reply).toMatch(/Phong Điền/);
      expect(scheduledRes.reply).toMatch(/7:30 – 20:00|Thứ 7|Chủ nhật/i);
    });
  });

  describe('Business compliance & policy guards', () => {
    it('strips markdown formatting and catches forbidden prices or unverified claims', () => {
      expect(stripMarkdownForChatBubble('### **Kiểm tra**\n- Mục `A` tại [Minh Nhật](https://example.com)')).toBe(
        'Kiểm tra\n• Mục A tại Minh Nhật',
      );

      expect(findPolicyViolation('Vệ sinh máy lạnh giá 150k/máy')).toBe('price_policy_violation');
      expect(findPolicyViolation('Phí kiểm tra 0đ, sửa từ 250.000đ')).toBe('price_policy_violation');
      expect(findPolicyViolation('Thợ có mặt sau 15 phút, bảo hành 12 tháng')).toBe(
        'unverified_claim_violation',
      );

      // Legitimate technical values must pass cleanly
      expect(
        findPolicyViolation(
          'Nên để 24–26°C, vệ sinh 3–6 tháng/lần, phòng 18m² dùng 1.5 HP gas R32, hotline 0939 370 109.',
        ),
      ).toBeNull();

      expect(normalizeQuickReplies(['**Gợi ý 1**', 'Gợi ý 1', 'Giá 150k'])).toEqual([
        'Gợi ý 1',
        'Đặt lịch kiểm tra tại nhà',
      ]);
    });

    it('never leaks currency numbers on pricing questions', async () => {
      const { service } = createService();
      const res = await service.respond({
        messages: [{ role: 'user', content: 'Vệ sinh máy lạnh giá bao nhiêu tiền vậy?' }],
      });
      expect(findPolicyViolation(res.reply)).toBeNull();
      expect(res.reply).toMatch(/báo rõ phương án \+ chi phí trước/i);
    });

    it('preserves user text question when an image is attached in local mode', async () => {
      const { service } = createService({}, createMockPrisma({ failDbReads: true }));
      const res = await service.respond({
        messages: [{ role: 'user', content: 'Máy lạnh Daikin báo lỗi U4 như ảnh này' }],
        image: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
      });
      expect(res.meta.matchedErrorCode).toBe('U4');
      expect(res.reply).toMatch(/dàn lạnh và dàn nóng/i);
      expect(res.reply).toMatch(/đã nhận ảnh/i);
    });
  });

  describe('In-chat consultation lead capture', () => {
    it('asks for customer name when only phone is provided, then saves once name arrives', async () => {
      const createConsultation = jest.fn().mockResolvedValue({ id: 'lead-101' });
      const prisma = createMockPrisma({ createConsultation });
      const { service } = createService({}, prisma);

      const turn1 = await service.respond({
        messages: [{ role: 'user', content: 'Máy lạnh Daikin ở Cái Răng chảy nước, gọi mình 0907123456' }],
      });
      expect(turn1.consultationSaved).toBe(false);
      expect(createConsultation).not.toHaveBeenCalled();
      expect(turn1.session.customerPhone).toBe('0907123456');
      expect(turn1.session.diagnosticStep).toBe('booking-collect-info');

      const turn2 = await service.respond({
        messages: [
          { role: 'user', content: 'Máy lạnh Daikin ở Cái Răng chảy nước, gọi mình 0907123456' },
          { role: 'assistant', content: turn1.reply },
          { role: 'user', content: 'Anh Phúc' },
        ],
        session: turn1.session,
      });
      expect(turn2.consultationSaved).toBe(true);
      expect(turn2.session.consultationSubmitted).toBe(true);
      expect(createConsultation).toHaveBeenCalledTimes(1);
      expect(createConsultation).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            customerName: 'Anh Phúc',
            customerPhone: '0907123456',
            notes: expect.stringContaining('Daikin'),
          }),
        }),
      );

      // Follow-up message must NOT create a duplicate lead
      const turn3 = await service.respond({
        messages: [
          { role: 'user', content: 'Máy lạnh Daikin ở Cái Răng chảy nước, gọi mình 0907123456' },
          { role: 'assistant', content: turn1.reply },
          { role: 'user', content: 'Anh Phúc' },
          { role: 'assistant', content: turn2.reply },
          { role: 'user', content: 'Cảm ơn bạn nhé' },
        ],
        session: turn2.session,
      });
      expect(turn3.consultationSaved).toBe(false);
      expect(createConsultation).toHaveBeenCalledTimes(1);
    });

    it('never submits Minh Nhật own hotline as a customer phone', async () => {
      const createConsultation = jest.fn();
      const prisma = createMockPrisma({ createConsultation });
      const { service } = createService({}, prisma);

      const res = await service.respond({
        messages: [{ role: 'user', content: 'Mình tên Nam, số 0939 370 109 có dùng Zalo không?' }],
      });
      expect(res.consultationSaved).toBe(false);
      expect(res.session.customerPhone).toBeUndefined();
      expect(createConsultation).not.toHaveBeenCalled();
    });
  });

  describe('Multimodal LLM integration & policy fallback', () => {
    it('calls Gemini Vision with inline_data when GEMINI_API_KEY is configured', async () => {
      const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        reply: '**Quan sát từ ảnh**: Màn hình máy lạnh đang báo mã lỗi U4. Bạn nên ngắt CB 5 phút thử một lần, nếu còn báo hãy đặt lịch thợ kiểm tra dây tín hiệu và bo mạch.',
                        quickReplies: ['Đặt lịch kiểm tra tại nhà', 'Cách báo giá trước khi sửa'],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
      } as unknown as Response);

      const { service } = createService({ GEMINI_API_KEY: 'test-gemini-key' });
      const res = await service.respond({
        messages: [{ role: 'user', content: 'Xem giup minh anh nay bi loi gi' }],
        image: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
      });

      expect(fetchSpy).toHaveBeenCalledTimes(1);
      const rawBody = fetchSpy.mock.calls[0]?.[1]?.body;
      const bodyStr = typeof rawBody === 'string' ? rawBody : '';
      expect(bodyStr).toContain('inline_data');
      expect(res.meta.engine).toBe('llm');
      expect(res.meta.provider).toBe('gemini');
      expect(res.reply).not.toContain('**');
      expect(res.reply).toContain('Quan sát từ ảnh');
      expect(res.quickReplies).toEqual([
        'Đặt lịch kiểm tra tại nhà',
        'Cách báo giá trước khi sửa',
      ]);
    });

    it('rejects LLM output that hallucinates prices and falls back cleanly', async () => {
      jest.spyOn(global, 'fetch').mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        reply: 'Vệ sinh máy lạnh bên mình giá chỉ 150k mỗi máy tại Cần Thơ.',
                        quickReplies: ['Đặt lịch ngay', 'Hỏi thêm'],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
      } as unknown as Response);

      const { service } = createService({ GEMINI_API_KEY: 'test-gemini-key' });
      const res = await service.respond({
        messages: [{ role: 'user', content: 'Vệ sinh máy lạnh giá sao?' }],
      });

      expect(res.meta.engine).toBe('hybrid-local');
      expect(findPolicyViolation(res.reply)).toBeNull();
      expect(res.reply).not.toContain('150k');
    });

    it('supports OpenAI-compatible provider and falls back gracefully on upstream errors', async () => {
      const fetchSpy = jest.spyOn(global, 'fetch').mockRejectedValue(new Error('ETIMEDOUT'));

      const { service } = createService({
        OPENAI_API_KEY: 'test-openai-key',
        AI_CHAT_BASE_URL: 'https://api.example.com/v1',
      });
      const res = await service.respond({
        messages: [{ role: 'user', content: 'Máy giặt LG báo lỗi OE' }],
      });

      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(res.meta.engine).toBe('hybrid-local');
      expect(res.meta.matchedErrorCode).toBe('OE');
      expect(res.reply).toMatch(/không xả được nước/i);
    });
  });
});
