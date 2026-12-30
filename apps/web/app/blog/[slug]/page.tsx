import { BlogTocScrollSpy } from '@/components/blog/blog-toc-scrollspy';
import { HeroWords } from '@/components/home-ice-blue/hero-words';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowRight, CalendarDays, Share2 } from 'lucide-react';
import { getArticleSections, getWebsiteContent } from '@/lib/content/website-content';
import { JsonLdScript } from '@/components/seo/json-ld-script';
import { LoadingImage } from '@/components/ui/loading-image';
import { PageHeroAtmosphere } from '@/components/redesign/page-hero-atmosphere';
import { articleJsonLd, breadcrumbJsonLd } from '@/lib/seo/json-ld';
import { absoluteUrl, buildMetadata } from '@/lib/seo/metadata';
import { blogContent } from '@/lib/content/blog-content';
import { coverSize, getPublicImageDimensions } from '@/lib/image-sizes';


export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { posts } = await getWebsiteContent();
  const post = posts.find((item) => item.slug === slug);
  if (!post) return {};
  const postImage = post.image;
  return buildMetadata({
    title: post.title,
    description: post.excerpt,
    path: `/blog/${slug}`,
    image: postImage,
    type: 'article',
  });
}

export default async function BlogDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { posts } = await getWebsiteContent();
  const post = posts.find((item) => item.slug === slug);
  if (!post) notFound();
  const postImage = post.image;

  // The 16:11 crop must fit both source dimensions at 2x on tablets.
  const source = getPublicImageDimensions(postImage);
  const maxPhotoWidth = source && Math.floor(Math.min(source[0], source[1] * 16 / 11) / 2);
  const photoSizes = [
    `(min-width: 1024px) ${coverSize(postImage, '520px', '290px')}`,
    coverSize(postImage, '100vw', 'max(210px, 68.75vw)'),
  ].join(', ');

  const { services, categories } = await getWebsiteContent();
  const category = categories.find((item) => item.slug === post.category);
  const sections = getArticleSections(post);
  const relatedServices = Object.entries(blogContent).find(([key]) => key === slug)?.[1].services ?? [];
  const relatedPosts = posts.filter((item) => item.slug !== slug)
    .sort((a, b) => Number(b.category === post.category) - Number(a.category === post.category))
    .slice(0, 4);

  return (
    <main className="mn-editorial">
      <section className="mn-container mn-editorial-hero mn-panel" data-u216-hero>
        <div>
          <Link
            href="/blog"
            className="inline-flex min-h-[44px] items-center gap-2 text-sm font-semibold text-primary"
          >
            <ArrowRight className="h-4 w-4 rotate-180" />
            Bài viết
          </Link>
          <div className="mt-4 grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_420px] lg:items-center lg:gap-8">
            <div className="min-w-0">
              {category ? (
                <Link
                  href={`/blog/category/${category.slug}`}
                  data-u216="badge"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-[#E0F4FF] px-4 py-2 text-xs font-semibold uppercase text-primary"
                >
                  <CalendarDays className="h-4 w-4" />
                  {category.name}
                </Link>
              ) : null}
              <h1 className="mt-5 max-w-4xl text-2xl font-bold leading-[1.2] tracking-[-0.02em] sm:text-4xl" aria-label={post.title}>
                <HeroWords text={post.title} />
              </h1>
              <p className="mt-4 max-w-2xl text-base leading-7 text-[#334155]" data-u216="description">{post.excerpt}</p>
            </div>
            <div
              className="relative mx-auto aspect-[16/11] min-h-[210px] w-full overflow-hidden rounded-md border border-[#DCE8F8] bg-[#F2F7FF] shadow-xl shadow-[#16357A]/10"
              style={{ maxWidth: maxPhotoWidth }}
              data-u216="art"
            >
              <LoadingImage loading="eager"
                src={postImage}
                alt={post.imageAlt}
                fill
                priority
                reveal="none"
                showLoader={false}
                className="object-cover"
                sizes={photoSizes}
              />
              <PageHeroAtmosphere mode="aurora-ribbons" />
            </div>
          </div>
        </div>
      </section>

      <section className="mn-container mn-editorial-layout mn-tone-section mn-tone-light">
        <BlogTocScrollSpy sections={sections} shareUrl={absoluteUrl(`/blog/${slug}`)} />

        <article className="min-w-0 rounded-md border border-[#DCE8F8] bg-white p-4 shadow-sm sm:p-5 md:p-8" data-reveal="" style={{ '--d': '0.08s' } as React.CSSProperties}>
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#DCE8F8] bg-[#F2F7FF] px-3.5 py-2 text-sm text-[#334155]">
            <span>Thông tin từ</span>
            <strong className="font-bold text-[#16357A]">Điện Lạnh Minh Nhật</strong>
            <span>— hướng dẫn nhận biết ban đầu; kết luận sửa chữa cần kiểm tra thiết bị thực tế và đối chiếu tài liệu đúng model.</span>
          </div>
          {sections.map(section => (
            <section key={section.id}>
              <h2 id={section.id} className="mt-10 scroll-mt-36 text-xl font-bold sm:text-2xl">{section.title}</h2>
              {section.paragraphs.map(paragraph => <p key={paragraph} className="mt-3 leading-8 text-[#334155]">{paragraph}</p>)}
            </section>
          ))}
          <nav aria-label="Dịch vụ liên quan đến bài viết" className="mt-8 grid gap-1.5">
            <h2 className="text-lg font-bold">Cần hỗ trợ tại Cần Thơ?</h2>
            {relatedServices.map(slug => {
              const service = services.find(item => item.slug === slug);
              return service ? <Link key={slug} href={`/services/${slug}`} className="mn-text-link inline-flex min-h-[44px] items-center">{service.title} tại Cần Thơ →</Link> : null;
            })}
          </nav>

          <div className="mt-8 flex flex-wrap gap-3 text-sm">
            <a
              className="inline-flex min-h-11 items-center gap-2 rounded-md border border-[#DCE8F8] bg-white px-3.5 py-2 font-medium text-[#334155] transition duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:text-primary hover:shadow-sm"
              href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(absoluteUrl(`/blog/${slug}`))}`}
              target="_blank"
              rel="noreferrer"
            >
              <Share2 className="h-4 w-4" />
              Chia sẻ Facebook
            </a>
            <a
              className="inline-flex min-h-11 items-center gap-2 rounded-md border border-[#DCE8F8] bg-white px-3.5 py-2 font-medium text-[#334155] transition duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:text-primary hover:shadow-sm"
              href={`https://zalo.me/share?u=${encodeURIComponent(absoluteUrl(`/blog/${slug}`))}`}
              target="_blank"
              rel="noreferrer"
            >
              <Share2 className="h-4 w-4" />
              Chia sẻ Zalo
            </a>
          </div>
        </article>

        <aside className="min-w-0">
          <p className="font-bold" data-reveal="">Bài liên quan</p>
          <div className="mt-3 grid gap-3">
            {relatedPosts.map((item, index) => (
              <Link
                key={item.slug}
                href={`/blog/${item.slug}`}
                data-reveal=""
                style={{ '--d': `${(index % 4) * 0.07}s` } as React.CSSProperties}
                className="group grid grid-cols-[82px_1fr] gap-3 rounded-md border border-[#DCE8F8] bg-white p-3 text-sm shadow-sm transition duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md"
              >
                <span className="relative h-20 overflow-hidden rounded-md bg-[#F2F7FF]">
                  <LoadingImage loading="eager"
                    src={item.image}
                    alt={item.title}
                    fill
                    className="object-cover transition duration-500 group-hover:scale-105"
                    sizes={coverSize(item.image, '86px', '84px')}
                  />
                </span>
                <span className="font-semibold leading-5 text-[#16357A] group-hover:text-primary">
                  {item.title}
                </span>
              </Link>
            ))}
          </div>
        </aside>
      </section>

      <JsonLdScript
        data={articleJsonLd(post.title, post.excerpt, postImage, `/blog/${post.slug}`)}
      />
      <JsonLdScript
        data={breadcrumbJsonLd([
          { name: 'Trang chủ', path: '/' },
          { name: 'Bài viết', path: '/blog' },
          { name: post.title, path: `/blog/${post.slug}` },
        ])}
      />
    </main>
  );
}
