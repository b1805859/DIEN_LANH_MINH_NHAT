import Link from 'next/link';
import { buildMetadata } from '@/lib/seo/metadata';
import { PageHero } from '@/components/redesign/ui';
import { siteContent } from '@/lib/content/site-content';

export const metadata = buildMetadata({
  title: 'Chính sách bảo mật',
  description: 'Chính sách thu thập, lưu trữ, sử dụng và quyền xóa thông tin khách hàng của Điện Lạnh Minh Nhật.',
  path: '/privacy-policy',
});

const PRIVACY_SECTIONS = [
  {
    title: '1. Phạm vi thông tin tiếp nhận',
    body: 'Minh Nhật chỉ tiếp nhận họ tên, số điện thoại và khu vực/tình trạng thiết bị khi bạn chủ động gửi biểu mẫu tư vấn hoặc liên hệ qua hotline, Zalo.',
  },
  {
    title: '2. Mục đích & thời gian lưu trữ',
    body: 'Thông tin chỉ được dùng để gọi lại tư vấn, khảo sát, báo giá trước khi làm và hỗ trợ bảo hành sau dịch vụ; dữ liệu được lưu trong thời gian cần thiết để xử lý yêu cầu và theo dõi bảo hành.',
  },
  {
    title: '3. Bảo vệ dữ liệu & cookie',
    body: 'Dữ liệu liên hệ không bán hay chia sẻ cho bên thứ ba ngoài phạm vi hỗ trợ kỹ thuật theo yêu cầu của bạn. Trình duyệt chỉ lưu tùy chọn giao diện (sáng/tối) và thống kê truy cập ẩn danh (nếu được kích hoạt).',
  },
  {
    title: '4. Quyền chỉnh sửa & xóa thông tin',
    body: `Bạn có quyền yêu cầu xem lại, chỉnh sửa hoặc xóa họ tên, số điện thoại đã gửi bất kỳ lúc nào bằng cách gọi ${siteContent.phoneDisplay} hoặc nhắn Zalo.`,
  },
];

export default function PrivacyPolicyPage() {
  return (
    <main className="mn-reference-page mn-policy-page">
      <PageHero
        title="Chính sách bảo mật"
        description="Cách Minh Nhật tiếp nhận và sử dụng thông tin bạn gửi để tư vấn, hỗ trợ kiểm tra và bảo hành."
        showEyebrow={false}
      />
      <div className="mn-container mn-reading-content mn-tone-section mn-tone-light">
        <article className="mn-article mn-panel space-y-5">
          <p className="m-0 text-base leading-relaxed text-[#16357A]" data-reveal="">
            Biểu mẫu tư vấn trên website chỉ yêu cầu họ tên và số điện thoại. Minh Nhật dùng thông tin này để gọi lại. Bạn có thể trao đổi thêm địa chỉ và tình trạng máy khi liên hệ.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            {PRIVACY_SECTIONS.map((sec, index) => (
              <section
                key={sec.title}
                data-reveal=""
                style={{ '--d': `${index * 70}ms` } as React.CSSProperties}
                className="rounded-xl border border-[#0084FF] bg-[#F2F7FF] p-4 transition duration-200 hover:-translate-y-0.5 hover:border-[#F2F7FF] hover:shadow-sm"
              >
                <h2 className="m-0 text-[15px] font-semibold text-[#16357A]">{sec.title}</h2>
                <p className="mt-2 text-sm leading-relaxed text-[#005CB8]">{sec.body}</p>
              </section>
            ))}
          </div>
          <div className="flex flex-wrap gap-3 pt-2" data-reveal="">
            <Link
              href="/contact#tu-van"
              className="inline-flex min-h-[44px] items-center rounded-full bg-[#B45309] px-5 py-2 text-sm font-bold text-white transition duration-200 hover:-translate-y-0.5 hover:bg-[#9A3412] hover:shadow-sm"
            >
              Liên hệ hỗ trợ
            </Link>
            <Link
              href="/faq"
              className="inline-flex min-h-[44px] items-center rounded-full border border-[#B45309] bg-white px-5 py-2 text-sm font-bold text-[#B45309] transition duration-200 hover:-translate-y-0.5 hover:bg-[#FFF5EB] hover:shadow-sm"
            >
              Xem câu hỏi thường gặp
            </Link>
          </div>
        </article>
      </div>
    </main>
  );
}
