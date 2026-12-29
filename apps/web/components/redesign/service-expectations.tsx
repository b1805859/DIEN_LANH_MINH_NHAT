import { BadgeCheck, CalendarClock, ReceiptText } from 'lucide-react';

const items = [
  { icon: ReceiptText, title: 'Chi phí trước khi làm', text: 'Hỏi rõ phí kiểm tra, tiền công, vật tư và khoản phát sinh nếu có. Thợ kiểm tra và trao đổi báo giá để bạn quyết định trước khi sửa.' },
  { icon: BadgeCheck, title: 'Hỗ trợ sau sửa chữa', text: 'Trước khi đồng ý sửa, hãy xác nhận hạng mục nào được bảo hành, thời hạn và điều kiện áp dụng. Giữ lại thông tin công việc để tiện liên hệ hỗ trợ.' },
  { icon: CalendarClock, title: 'Tư vấn & thống nhất thời gian', text: 'Gửi yêu cầu tư vấn trên web, gọi hotline hoặc nhắn Zalo. Minh Nhật sẽ liên hệ trao đổi tình trạng máy và thống nhất thời gian hỗ trợ phù hợp.' },
];

export function ServiceExpectations() {
  return (
    <section className="mn-service-expectations" aria-label="Thông tin cần trao đổi trước khi nhận tư vấn">
      <h2 data-reveal="">Thông tin cần rõ trước khi kỹ thuật viên kiểm tra</h2>
      <div>
        {items.map(({ icon: Icon, title, text }, index) => (
          <article
            key={title}
            data-reveal=""
            style={{ '--d': `${index * 0.08}s` } as React.CSSProperties}
          >
            <Icon size={24} aria-hidden="true" />
            <h3>{title}</h3>
            <p>{text}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
