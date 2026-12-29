import Link from 'next/link';
import { buildMetadata } from '@/lib/seo/metadata';
import { PageHero } from '@/components/redesign/ui';

export const metadata = buildMetadata({
  title: 'Điều khoản dịch vụ',
  description: 'Điều khoản sử dụng dịch vụ sửa chữa và bảo trì điện lạnh của Điện Lạnh Minh Nhật.',
  path: '/terms-of-service',
});

const TERMS_ITEMS = [
  {
    title: '1. Đơn vị sửa chữa độc lập',
    body: 'Minh Nhật là đơn vị sửa chữa, bảo trì độc lập tại Cần Thơ (không phải trung tâm bảo hành ủy quyền của các hãng). Website chỉ giới thiệu thông tin và tiếp nhận liên hệ tư vấn, không bán hàng trực tuyến.',
  },
  {
    title: '2. Kiểm tra & báo giá trước',
    body: 'Kỹ thuật viên kiểm tra thực tế và thống nhất phương án, chi phí với khách hàng trước khi tiến hành sửa chữa hoặc thay thế linh kiện.',
  },
  {
    title: '3. Nghiệm thu tại chỗ',
    body: 'Sau khi hoàn thành, thiết bị được chạy thử ổn định để khách hàng kiểm tra trực tiếp trước khi bàn giao.',
  },
  {
    title: '4. Điều kiện bảo hành rõ ràng',
    body: 'Các hạng mục sửa chữa và linh kiện thay thế được thông báo rõ thời hạn bảo hành (thường 3 – 6 tháng tùy hạng mục). Bảo hành không áp dụng cho hư hỏng do nguồn điện/nước bất thường, va đập hoặc tự ý tháo mở sau bàn giao.',
  },
];

export default function TermsPage() {
  return (
    <main className="mn-reference-page mn-policy-page">
      <PageHero
        title="Điều khoản dịch vụ"
        description="Nguyên tắc làm việc minh bạch từ khâu tiếp nhận yêu cầu, báo giá đến nghiệm thu và bảo hành."
        showEyebrow={false}
      />
      <div className="mn-container mn-reading-content mn-tone-section mn-tone-light">
        <article className="mn-article mn-panel space-y-5">
          <p className="m-0 text-base leading-relaxed text-[#16357A]" data-reveal="">
            Khách hàng được báo giá trước khi thực hiện. Chi phí thực tế phụ thuộc tình trạng thiết bị và phạm vi công việc.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            {TERMS_ITEMS.map((item, index) => (
              <section
                key={item.title}
                data-reveal=""
                style={{ '--d': `${index * 70}ms` } as React.CSSProperties}
                className="rounded-xl border border-[#0084FF] bg-[#F2F7FF] p-4 transition duration-200 hover:-translate-y-0.5 hover:border-[#F2F7FF] hover:shadow-sm"
              >
                <h2 className="m-0 text-[15px] font-semibold text-[#16357A]">{item.title}</h2>
                <p className="mt-2 text-sm leading-relaxed text-[#005CB8]">{item.body}</p>
              </section>
            ))}
          </div>
          <div className="flex flex-wrap gap-3 pt-2" data-reveal="">
            <Link
              href="/services"
              className="inline-flex min-h-[44px] items-center rounded-full bg-[#B45309] px-5 py-2 text-sm font-bold text-white transition duration-200 hover:-translate-y-0.5 hover:bg-[#9A3412] hover:shadow-sm"
            >
              Xem tất cả dịch vụ
            </Link>
            <Link
              href="/contact#tu-van"
              className="inline-flex min-h-[44px] items-center rounded-full border border-[#B45309] bg-white px-5 py-2 text-sm font-bold text-[#B45309] transition duration-200 hover:-translate-y-0.5 hover:bg-[#FFF5EB] hover:shadow-sm"
            >
              Nhận tư vấn
            </Link>
          </div>
        </article>
      </div>
    </main>
  );
}
