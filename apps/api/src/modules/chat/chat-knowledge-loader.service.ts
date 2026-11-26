import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import {
  BUSINESS_DEFAULTS,
  STATIC_SERVICES,
  buildStaticKnowledgeSnapshot,
} from './chat-knowledge';
import { serviceSlugToDevice } from './chat-engine';
import type { KnowledgeArticle, KnowledgeFaq, KnowledgeService, KnowledgeSnapshot } from './chat.types';

const CACHE_TTL_MS = 5 * 60 * 1000;

@Injectable()
export class ChatKnowledgeLoaderService {
  private readonly logger = new Logger(ChatKnowledgeLoaderService.name);
  private cachedSnapshot: KnowledgeSnapshot | null = null;
  private cachedAt = 0;

  constructor(private readonly prisma: PrismaService) {}

  async getSnapshot(): Promise<KnowledgeSnapshot> {
    const now = Date.now();
    if (this.cachedSnapshot && now - this.cachedAt < CACHE_TTL_MS) {
      return this.cachedSnapshot;
    }

    const fallback = buildStaticKnowledgeSnapshot();
    try {
      const [services, locations, faqs, posts, businessSetting] = await Promise.all([
        this.prisma.service.findMany({
          where: { isActive: true },
          orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }],
          select: {
            slug: true,
            name: true,
            summary: true,
            description: true,
            faqs: {
              where: { isActive: true },
              orderBy: { createdAt: 'asc' },
              select: { question: true, answer: true },
            },
          },
        }),
        this.prisma.location.findMany({
          where: { isActive: true },
          orderBy: [{ isPriority: 'desc' }, { name: 'asc' }],
          select: { name: true, isPriority: true },
        }),
        this.prisma.fAQ.findMany({
          where: { isActive: true },
          orderBy: { createdAt: 'asc' },
          take: 40,
          select: {
            question: true,
            answer: true,
            service: { select: { slug: true } },
          },
        }),
        this.prisma.blogPost.findMany({
          where: { status: 'PUBLISHED' },
          orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
          take: 15,
          select: {
            slug: true,
            title: true,
            excerpt: true,
            content: true,
            category: { select: { slug: true } },
          },
        }),
        this.prisma.setting.findUnique({
          where: { key: 'business' },
          select: { value: true },
        }),
      ]);

      const mergedServices = this.mergeServices(services);
      const mergedFaqs = this.mergeFaqs(faqs, fallback.faqs);
      const mergedArticles = this.mergeArticles(posts, fallback.articles);

      const priorityLocations = locations
        .filter((l) => l.isPriority)
        .map((l) => l.name.replace(/^Phường\s+/i, '').trim())
        .filter(Boolean);
      const scheduledLocations = locations
        .filter((l) => !l.isPriority)
        .map((l) => l.name.replace(/^(?:Phường|Quận|Huyện)\s+/i, '').trim())
        .filter(Boolean);

      const businessObj =
        businessSetting?.value && typeof businessSetting.value === 'object' && !Array.isArray(businessSetting.value)
          ? (businessSetting.value as Record<string, unknown>)
          : {};

      const phoneRaw =
        typeof businessObj.phone === 'string' && businessObj.phone.trim()
          ? businessObj.phone.replace(/\s+/g, '')
          : BUSINESS_DEFAULTS.phone;

      const snapshot: KnowledgeSnapshot = {
        businessName:
          typeof businessObj.name === 'string' && businessObj.name.trim()
            ? businessObj.name.trim()
            : fallback.businessName,
        phone: phoneRaw,
        phoneDisplay: phoneRaw.replace(/^(\d{4})(\d{3})(\d{3})$/, '$1 $2 $3'),
        address:
          typeof businessObj.address === 'string' && businessObj.address.trim()
            ? businessObj.address.trim()
            : fallback.address,
        workHours:
          typeof businessObj.workHours === 'string' && businessObj.workHours.trim()
            ? businessObj.workHours.trim()
            : fallback.workHours,
        workDays:
          typeof businessObj.workDays === 'string' && businessObj.workDays.trim()
            ? businessObj.workDays.trim()
            : fallback.workDays,
        zaloUrl:
          typeof businessObj.zaloUrl === 'string' && businessObj.zaloUrl.trim()
            ? businessObj.zaloUrl.trim()
            : fallback.zaloUrl,
        services: mergedServices,
        priorityDistricts:
          priorityLocations.length > 0 ? priorityLocations : fallback.priorityDistricts,
        scheduledDistricts:
          scheduledLocations.length > 0 ? scheduledLocations : fallback.scheduledDistricts,
        faqs: mergedFaqs,
        articles: mergedArticles,
      };

      this.cachedSnapshot = snapshot;
      this.cachedAt = now;
      return snapshot;
    } catch (error) {
      this.logger.warn(
        `Unable to load live CMS knowledge snapshot from DB; using curated static snapshot (${error instanceof Error ? error.message : 'unknown error'}).`,
      );
      this.cachedSnapshot = fallback;
      this.cachedAt = now;
      return fallback;
    }
  }

  private mergeServices(
    dbServices: Array<{
      slug: string;
      name: string;
      summary: string | null;
      description: string | null;
      faqs: Array<{ question: string; answer: string }>;
    }>,
  ): KnowledgeService[] {
    if (dbServices.length === 0) return STATIC_SERVICES;

    const bySlug = new Map<string, KnowledgeService>();
    for (const base of STATIC_SERVICES) {
      bySlug.set(base.slug, base);
    }

    const result: KnowledgeService[] = [];
    for (const row of dbServices) {
      const base = bySlug.get(row.slug);
      const mergedFaqs =
        row.faqs.length > 0 ? row.faqs : base?.faqs ?? [];

      result.push({
        slug: row.slug,
        name: row.name || base?.name || row.slug,
        device: base?.device ?? serviceSlugToDevice(row.slug) ?? 'ac',
        summary: row.summary || row.description || base?.summary || '',
        symptoms: base?.symptoms ?? [],
        inspection: base?.inspection ?? row.description ?? '',
        costFactors:
          base?.costFactors ??
          'Kỹ thuật viên khảo sát thực tế, trao đổi rõ phương án và chi phí trước khi thực hiện.',
        preparation: base?.preparation ?? 'Mô tả tình trạng thiết bị và địa chỉ tại Cần Thơ.',
        faqs: mergedFaqs,
      });
      bySlug.delete(row.slug);
    }

    // Keep any remaining curated static services not yet in DB
    for (const remaining of bySlug.values()) {
      result.push(remaining);
    }
    return result;
  }

  private mergeFaqs(
    dbFaqs: Array<{ question: string; answer: string; service: { slug: string } | null }>,
    staticFaqs: KnowledgeFaq[],
  ): KnowledgeFaq[] {
    const seen = new Set<string>();
    const merged: KnowledgeFaq[] = [];

    const pushUnique = (item: KnowledgeFaq) => {
      const key = item.question.trim().toLowerCase();
      if (!key || !item.answer.trim() || seen.has(key)) return;
      seen.add(key);
      merged.push(item);
    };

    for (const row of dbFaqs) {
      pushUnique({
        question: row.question,
        answer: row.answer,
        serviceSlug: row.service?.slug,
      });
    }
    for (const item of staticFaqs) {
      pushUnique(item);
    }
    return merged;
  }

  private mergeArticles(
    dbPosts: Array<{
      slug: string;
      title: string;
      excerpt: string | null;
      content: string;
      category: { slug: string } | null;
    }>,
    staticArticles: KnowledgeArticle[],
  ): KnowledgeArticle[] {
    const seen = new Set<string>();
    const merged: KnowledgeArticle[] = [];

    for (const post of dbPosts) {
      seen.add(post.slug);
      merged.push({
        slug: post.slug,
        title: post.title,
        excerpt: post.excerpt ?? '',
        content: post.content.slice(0, 1200),
        serviceSlugs: post.category?.slug ? [post.category.slug] : [],
      });
    }
    for (const article of staticArticles) {
      if (!seen.has(article.slug)) merged.push(article);
    }
    return merged;
  }
}
