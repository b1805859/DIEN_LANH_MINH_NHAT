export const APP_NAME = 'ĐIỆN LẠNH MINH NHẬT';

export const ASCII_APP_NAME = 'DIEN LANH MINH NHAT';

export const TARGET_CITY = 'Cần Thơ';

export const BUSINESS = {
  name: APP_NAME,
  phone: '0939370109',
  address: 'XP8W+263, Unnamed, Road, Cái Răng, Cần Thơ, Việt Nam',
  zaloUrl: 'https://zalo.me/0939370109',
  googleMapsUrl: 'https://maps.app.goo.gl/bxgjSHcq7YArXPxH6',
  googleMapsEmbedUrl:
    'https://maps.google.com/maps?cid=17203406110081857866&hl=vi&z=17&output=embed',
};

export const PRIORITY_DISTRICTS = [
  {
    name: 'Phường Ninh Kiều',
    shortName: 'Ninh Kiều',
    slug: 'ninh-kieu',
    highlight: 'Trung tâm Ninh Kiều',
  },
  {
    name: 'Phường Cái Răng',
    shortName: 'Cái Răng',
    slug: 'cai-rang',
    highlight: 'Cổng chào và khu dân cư Cái Răng',
  },
  {
    name: 'Phường Bình Thủy',
    shortName: 'Bình Thủy',
    slug: 'binh-thuy',
    highlight: 'Khu đô thị Bình Thủy',
  },
  {
    name: 'Phường Ô Môn',
    shortName: 'Ô Môn',
    slug: 'o-mon',
    highlight: 'Trung tâm Ô Môn',
  },
] as const;

export const SERVICES = [
  { name: 'Tháo dỡ, di dời máy lạnh', slug: 'thao-di-doi-may-lanh' },
  { name: 'Lắp đặt máy lạnh', slug: 'lap-dat-may-lanh' },
  { name: 'Vệ Sinh Máy Lạnh', slug: 've-sinh-may-lanh' },
  { name: 'Sửa Máy Lạnh', slug: 'sua-may-lanh' },
  { name: 'Sửa Tủ Lạnh', slug: 'sua-tu-lanh' },
  { name: 'Sửa Máy Giặt', slug: 'sua-may-giat' },
  { name: 'Vệ Sinh Máy Giặt', slug: 've-sinh-may-giat' },
  { name: 'Sửa Chữa Điện Nước', slug: 'sua-dien-nuoc' },
  { name: 'Sửa Lắp Máy Nước Uống Nóng Lạnh', slug: 'sua-lap-may-nuoc-uong-nong-lanh' },
  { name: 'Sửa Lắp Máy Nước Nóng Lạnh Tắm', slug: 'sua-lap-may-nuoc-nong-lanh-tam' },
] as const;

export const BLOG_CATEGORIES = [
  { name: 'Máy Lạnh', slug: 'may-lanh' },
  { name: 'Máy Giặt', slug: 'may-giat' },
  { name: 'Tủ Lạnh', slug: 'tu-lanh' },
  { name: 'Điện Nước', slug: 'dien-nuoc' },
  { name: 'Tiết Kiệm Điện', slug: 'tiet-kiem-dien' },
] as const;

export const BLOG_POSTS = [
  {
    title: 'Bao lâu nên vệ sinh máy lạnh một lần?',
    slug: 'bao-lau-nen-ve-sinh-may-lanh-mot-lan',
    category: 'may-lanh',
    image: '/images/diverse/blog-ac-pressure-wash-bag.webp',
    excerpt:
      'Bao lâu nên vệ sinh máy lạnh ở nhà, phòng trọ hoặc cửa hàng? Lịch vệ sinh còn tùy mức độ sử dụng.',
  },
  {
    title: 'Dấu hiệu máy lạnh cần nạp gas',
    slug: 'dau-hieu-may-lanh-can-nap-gas',
    category: 'may-lanh',
    image: '/images/diverse/ac-gas-manifold-macro.webp',
    excerpt: 'Máy lạnh yếu có phải do thiếu gas? Những dấu hiệu cần để thợ kiểm tra trước khi nạp.',
  },
  {
    title: 'Máy lạnh không lạnh nguyên nhân do đâu?',
    slug: 'may-lanh-khong-lanh-nguyen-nhan-do-dau',
    category: 'may-lanh',
    image: '/images/redesign/chay-thu-may-lanh-uniform-v1.webp',
    excerpt: 'Máy vẫn chạy nhưng phòng không mát: những nguyên nhân thường gặp và cách kiểm tra ban đầu.',
  },
  {
    title: 'Máy lạnh chảy nước phải làm sao?',
    slug: 'may-lanh-chay-nuoc-phai-lam-sao',
    category: 'may-lanh',
    image: '/images/diverse/ac-drain-pan-macro.webp',
    excerpt: 'Nhận biết nguyên nhân máy lạnh rò nước, nghẹt ống thoát và các bước xử lý ban đầu.',
  },
  {
    title: 'Các lỗi thường gặp ở tủ lạnh',
    slug: 'cac-loi-thuong-gap-o-tu-lanh',
    category: 'tu-lanh',
    image: '/images/diverse/blog-fridge-freezer-frost.webp',
    excerpt:
      'Những lỗi tủ lạnh thường gặp như yếu lạnh, đóng tuyết, rò nước và tiếng ồn bất thường.',
  },
  {
    title: 'Khi nào cần vệ sinh máy giặt?',
    slug: 'khi-nao-can-ve-sinh-may-giat',
    category: 'may-giat',
    image: '/images/diverse/blog-washer-detergent-tray.webp',
    excerpt: 'Dấu hiệu lồng giặt bám cặn, có mùi và lịch vệ sinh giúp quần áo sạch hơn.',
  },
  {
    title: 'Mẹo tiết kiệm điện khi sử dụng máy lạnh',
    slug: 'meo-tiet-kiem-dien-khi-su-dung-may-lanh',
    category: 'tiet-kiem-dien',
    image: '/images/diverse/blog-ac-energy-curtain.webp',
    excerpt: 'Cách cài đặt nhiệt độ, vệ sinh định kỳ và dùng máy lạnh hợp lý để giảm hao điện.',
  },
  {
    title: 'Cách nhận biết rò rỉ ống nước âm tường sớm',
    slug: 'cach-nhan-biet-ro-ri-ong-nuoc-am-tuong',
    category: 'dien-nuoc',
    image: '/images/service-cards/sua-dien-nuoc-v11.webp',
    excerpt: 'Dấu hiệu đồng hồ nước quay bất thường, tường ẩm mốc và cách kiểm tra ban đầu trước khi gọi thợ.',
  },
  {
    title: 'Nhảy CB (aptomat) liên tục: nguyên nhân và cách kiểm tra an toàn',
    slug: 'nhay-cb-aptomat-lien-tuc-nguyen-nhan-va-cach-kiem-tra',
    category: 'dien-nuoc',
    image: '/images/diverse/undersink-plumbing-macro.webp',
    excerpt: 'Phân biệt quá tải, rò điện thiết bị và các bước ngắt kiểm tra an toàn trong gia đình.',
  },
  {
    title: 'Khi nào nên kiểm tra hệ thống điện nước trong nhà?',
    slug: 'bao-duong-thiet-bi-dien-nuoc-gia-dinh-dinh-ky',
    category: 'dien-nuoc',
    image: '/images/diverse/bath-heater-plumbing-macro.webp',
    excerpt: 'Những dấu hiệu ở vòi khóa, van nước, ổ cắm và máy bơm cần kiểm tra sớm để tránh sự cố.',
  },
] as const;

export const FAQS = [
  {
    question: 'Bao lâu nên vệ sinh máy lạnh?',
    answer: 'Gia đình nên vệ sinh máy lạnh mỗi 3 đến 6 tháng tùy tần suất sử dụng.',
  },
  {
    question: 'Có báo giá trước khi sửa không?',
    answer: 'Có. Kỹ thuật viên kiểm tra, tư vấn nguyên nhân và báo giá trước khi thực hiện.',
  },
  {
    question: 'Minh Nhật nhận sửa ở đâu?',
    answer:
      'Minh Nhật nhận sửa tại Ninh Kiều, Cái Răng, Bình Thủy, Ô Môn và các khu vực lân cận ở Cần Thơ. Bạn gửi thông tin để được tư vấn và hỗ trợ tận nơi.',
  },
] as const;

export function findService(slug: string) {
  return SERVICES.find((service) => service.slug === slug);
}

export function findDistrict(slug: string) {
  return PRIORITY_DISTRICTS.find((district) => district.slug === slug);
}

export function findBlogPost(slug: string) {
  return BLOG_POSTS.find((post) => post.slug === slug);
}
