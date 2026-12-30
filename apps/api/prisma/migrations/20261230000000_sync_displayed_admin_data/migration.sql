-- Remove hidden/unrendered CMS records and synchronize active service and media URLs
-- so the Admin panel manages the exact data displayed on the live website.

BEGIN;

-- 1. Remove inactive services (e.g. retired nap-gas-may-lanh) not displayed on screen.
DELETE FROM "service_location_overrides"
WHERE "serviceId" IN (SELECT "id" FROM "services" WHERE "isActive" = false);

DELETE FROM "bookings"
WHERE "serviceId" IN (SELECT "id" FROM "services" WHERE "isActive" = false);

UPDATE "faqs"
SET "serviceId" = NULL, "updatedAt" = CURRENT_TIMESTAMP
WHERE "serviceId" IN (SELECT "id" FROM "services" WHERE "isActive" = false);

UPDATE "testimonials"
SET "serviceId" = NULL, "updatedAt" = CURRENT_TIMESTAMP
WHERE "serviceId" IN (SELECT "id" FROM "services" WHERE "isActive" = false);

UPDATE "seo_settings"
SET "serviceId" = NULL, "updatedAt" = CURRENT_TIMESTAMP
WHERE "serviceId" IN (SELECT "id" FROM "services" WHERE "isActive" = false);

DELETE FROM "services"
WHERE "isActive" = false;

-- 2. Sync active service imageUrl and imageAlt with the exact images displayed on screen.
UPDATE "services" AS s
SET
  "imageUrl" = v."imageUrl",
  "imageAlt" = v."imageAlt",
  "updatedAt" = CURRENT_TIMESTAMP
FROM (
  VALUES
    ('thao-di-doi-may-lanh', '/images/service-cards/thao-di-doi-may-lanh-v11.webp', 'Kỹ thuật viên Điện Lạnh Minh Nhật khóa gas dàn nóng trước khi tháo dỡ di dời máy lạnh'),
    ('lap-dat-may-lanh', '/images/service-cards/lap-dat-may-lanh-v11.webp', 'Kỹ thuật viên Điện Lạnh Minh Nhật lắp đặt và đấu nối dàn lạnh máy lạnh lên tường'),
    ('sua-may-lanh', '/images/service-cards/sua-may-lanh-v11.webp', 'Kỹ thuật viên Điện Lạnh Minh Nhật dùng ampe kìm kiểm tra bo mạch máy lạnh trên thang nhôm'),
    ('ve-sinh-may-lanh', '/images/service-cards/ve-sinh-may-lanh-v11.webp', 'Kỹ thuật viên Điện Lạnh Minh Nhật xịt rửa dàn lạnh máy lạnh có bạt hứng nước'),
    ('sua-may-giat', '/images/service-cards/sua-may-giat-v11.webp', 'Kỹ thuật viên Điện Lạnh Minh Nhật kiểm tra puly, dây curoa và mô-tơ phía sau máy giặt đứng'),
    ('ve-sinh-may-giat', '/images/service-cards/ve-sinh-may-giat-v11.webp', 'Kỹ thuật viên Điện Lạnh Minh Nhật tháo rời lồng giặt inox xịt rửa áp lực cao'),
    ('sua-tu-lanh', '/images/service-cards/sua-tu-lanh-v11.webp', 'Kỹ thuật viên Điện Lạnh Minh Nhật kiểm tra máy nén và rơ-le phía sau tủ lạnh'),
    ('sua-dien-nuoc', '/images/service-cards/sua-dien-nuoc-v11.webp', 'Kỹ thuật viên Điện Lạnh Minh Nhật kiểm tra và siết khớp nối ống nước dưới bồn rửa'),
    ('sua-lap-may-nuoc-uong-nong-lanh', '/images/service-cards/sua-lap-may-nuoc-uong-nong-lanh-v11.webp', 'Kỹ thuật viên Điện Lạnh Minh Nhật kiểm tra và thay lõi lọc bên trong máy nước uống nóng lạnh'),
    ('sua-lap-may-nuoc-nong-lanh-tam', '/images/service-cards/sua-lap-may-nuoc-nong-lanh-tam-v11.webp', 'Kỹ thuật viên Điện Lạnh Minh Nhật mở vỏ đo bo mạch máy nước nóng lạnh tắm')
) AS v("slug", "imageUrl", "imageAlt")
WHERE s."slug" = v."slug";

-- 3. Remove unpublished/hidden blog posts not displayed on screen.
UPDATE "faqs"
SET "blogPostId" = NULL, "updatedAt" = CURRENT_TIMESTAMP
WHERE "blogPostId" IN (SELECT "id" FROM "blog_posts" WHERE "status" <> 'PUBLISHED');

UPDATE "seo_settings"
SET "blogPostId" = NULL, "updatedAt" = CURRENT_TIMESTAMP
WHERE "blogPostId" IN (SELECT "id" FROM "blog_posts" WHERE "status" <> 'PUBLISHED');

DELETE FROM "blog_posts"
WHERE "status" <> 'PUBLISHED';

-- 4. Remove empty blog categories with no displayed posts (e.g. dien-nuoc).
DELETE FROM "categories"
WHERE "id" NOT IN (
  SELECT DISTINCT "categoryId"
  FROM "blog_posts"
  WHERE "categoryId" IS NOT NULL
);

-- 5. Sync featured media files of displayed blog posts to exact live-rendered images.
UPDATE "media_files" AS m
SET
  "fileName" = v."fileName",
  "originalName" = v."fileName",
  "mimeType" = 'image/webp',
  "size" = v."size",
  "url" = v."url",
  "visibility" = 'PUBLIC',
  "updatedAt" = CURRENT_TIMESTAMP
FROM (
  VALUES
    ('website-blog-image-bao-lau-nen-ve-sinh-may-lanh-mot-lan', 've-sinh-may-lanh-v11.webp', 216394, '/images/service-cards/ve-sinh-may-lanh-v11.webp'),
    ('website-blog-image-dau-hieu-may-lanh-can-nap-gas', 'ac-gas-manifold-macro.webp', 66180, '/images/diverse/ac-gas-manifold-macro.webp'),
    ('website-blog-image-may-lanh-khong-lanh-nguyen-nhan-do-dau', 'support-condenser-uniform-v1.webp', 90910, '/images/redesign/home-carousel/support-condenser-uniform-v1.webp'),
    ('website-blog-image-may-lanh-chay-nuoc-phai-lam-sao', 've-sinh-may-lanh-v11.webp', 216394, '/images/service-cards/ve-sinh-may-lanh-v11.webp'),
    ('website-blog-image-cac-loi-thuong-gap-o-tu-lanh', 'sua-tu-lanh-v11.webp', 371278, '/images/service-cards/sua-tu-lanh-v11.webp'),
    ('website-blog-image-khi-nao-can-ve-sinh-may-giat', 've-sinh-may-giat-v11.webp', 553354, '/images/service-cards/ve-sinh-may-giat-v11.webp'),
    ('website-blog-image-meo-tiet-kiem-dien-khi-su-dung-may-lanh', 'sua-may-lanh-realism-v2-uniform-v1.webp', 137326, '/images/redesign/sua-may-lanh-realism-v2-uniform-v1.webp')
) AS v("id", "fileName", "size", "url")
WHERE m."id" = v."id";

-- 6. Delete orphaned media files not attached to any displayed blog post (e.g. broken seed-blog-image-*).
DELETE FROM "media_files"
WHERE "id" NOT IN (
  SELECT DISTINCT "featuredImageId"
  FROM "blog_posts"
  WHERE "featuredImageId" IS NOT NULL
);

-- 7. Delete inactive FAQs not displayed on screen.
DELETE FROM "faqs"
WHERE "isActive" = false;

COMMIT;
