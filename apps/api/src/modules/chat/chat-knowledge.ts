import type {
  ChatDevice,
  KnowledgeArticle,
  KnowledgeFaq,
  KnowledgeService,
  KnowledgeSnapshot,
} from './chat.types';

export type ErrorCodeEntry = {
  code: string;
  aliases?: string[];
  device: ChatDevice;
  brands: string[];
  meaning: string;
  safeCheck: string;
  caution?: string;
};

export type DistrictEntry = {
  name: string;
  slug: string;
  tier: 'priority' | 'scheduled';
  aliases: string[];
};

export const BUSINESS_DEFAULTS = {
  businessName: 'Điện Lạnh Minh Nhật',
  phone: '0939370109',
  phoneDisplay: '0939 370 109',
  address: 'XP8W+263, Unnamed, Road, Cái Răng, Cần Thơ, Việt Nam',
  workHours: '7:30 – 20:00',
  workDays: 'Thứ 2 – Chủ nhật',
  zaloUrl: 'https://zalo.me/0939370109',
} as const;

export const CAN_THO_DISTRICTS: DistrictEntry[] = [
  {
    name: 'Ninh Kiều',
    slug: 'ninh-kieu',
    tier: 'priority',
    aliases: [
      'ninh kieu',
      'xuan khanh',
      'hung loi',
      'an khanh',
      'an binh',
      'an hoa',
      'an cu',
      'an phu',
      'cai khe',
      'tan an',
      'thoi binh',
      'an nghiep',
      'an lac',
      '30 thang 4',
      '3 thang 2',
      'mau than',
      'nguyen van cu',
      'tran hung dao',
      'dai hoc can tho',
      'dh can tho',
      'ben ninh kieu',
    ],
  },
  {
    name: 'Cái Răng',
    slug: 'cai-rang',
    tier: 'priority',
    aliases: [
      'cai rang',
      'hung phu',
      'hung thanh',
      'le binh',
      'thuong thanh',
      'phu thu',
      'ba lang',
      'tan phu',
      'kdc 586',
      'khu dan cu 586',
      'nam long',
      'hong loan',
      'hoang quan',
      'vo nguyen giap',
      'cho noi cai rang',
    ],
  },
  {
    name: 'Bình Thủy',
    slug: 'binh-thuy',
    tier: 'priority',
    aliases: [
      'binh thuy',
      'tra noc',
      'tra an',
      'an thoi',
      'bui huu nghia',
      'long tuyen',
      'long hoa',
      'thoi an dong',
      'stella',
      'stella mega city',
      'cach mang thang 8',
      'le hong phong',
    ],
  },
  {
    name: 'Ô Môn',
    slug: 'o-mon',
    tier: 'priority',
    aliases: [
      'o mon',
      'chau van liem',
      'thoi hoa',
      'thoi long',
      'phuoc thoi',
      'truong lac',
      'thoi an',
      'long hung',
    ],
  },
  {
    name: 'Thốt Nốt',
    slug: 'thot-not',
    tier: 'scheduled',
    aliases: ['thot not', 'thuan hung', 'trung nhut', 'tan loc', 'thoi thuan'],
  },
  {
    name: 'Phong Điền',
    slug: 'phong-dien',
    tier: 'scheduled',
    aliases: ['phong dien', 'my khanh', 'nhon ai', 'tan thoi', 'giai xuan'],
  },
  {
    name: 'Thới Lai',
    slug: 'thoi-lai',
    tier: 'scheduled',
    aliases: ['thoi lai', 'truong thanh', 'dinh mon', 'dong thuan'],
  },
  {
    name: 'Cờ Đỏ',
    slug: 'co-do',
    tier: 'scheduled',
    aliases: ['co do', 'thoi hung', 'trung an', 'trung thanh'],
  },
  {
    name: 'Vĩnh Thạnh',
    slug: 'vinh-thanh',
    tier: 'scheduled',
    aliases: ['vinh thanh', 'thanh an', 'thanh loc', 'vinh trinh'],
  },
];

export const OUT_OF_AREA_LOCATIONS: Array<{ name: string; aliases: string[] }> = [
  { name: 'TP.HCM', aliases: ['tp hcm', 'tphcm', 'ho chi minh', 'sai gon', 'hcm'] },
  { name: 'Hà Nội', aliases: ['ha noi'] },
  { name: 'Đà Nẵng', aliases: ['da nang'] },
  { name: 'Vĩnh Long', aliases: ['vinh long', 'binh minh'] },
  { name: 'Hậu Giang', aliases: ['hau giang', 'vi thanh', 'nga bay', 'chau thanh a'] },
  { name: 'An Giang', aliases: ['an giang', 'long xuyen', 'chau doc'] },
  { name: 'Sóc Trăng', aliases: ['soc trang'] },
  { name: 'Đồng Tháp', aliases: ['dong thap', 'cao lanh', 'sa dec'] },
  { name: 'Kiên Giang', aliases: ['kien giang', 'rach gia', 'phu quoc'] },
  { name: 'Bạc Liêu', aliases: ['bac lieu'] },
  { name: 'Cà Mau', aliases: ['ca mau'] },
  { name: 'Bến Tre', aliases: ['ben tre'] },
  { name: 'Trà Vinh', aliases: ['tra vinh'] },
  { name: 'Tiền Giang', aliases: ['tien giang', 'my tho'] },
  { name: 'Bình Dương', aliases: ['binh duong'] },
  { name: 'Đồng Nai', aliases: ['dong nai', 'bien hoa'] },
];

export const APPLIANCE_BRANDS: Array<{ name: string; aliases: string[] }> = [
  { name: 'Daikin', aliases: ['daikin', 'daiking', 'dai kin'] },
  { name: 'Panasonic', aliases: ['panasonic', 'pana'] },
  { name: 'LG', aliases: ['lg'] },
  { name: 'Samsung', aliases: ['samsung', 'sam sung', 'ss'] },
  { name: 'Toshiba', aliases: ['toshiba', 'tosiba'] },
  { name: 'Electrolux', aliases: ['electrolux', 'elec', 'electroluc', 'electroluz'] },
  { name: 'Casper', aliases: ['casper', 'capser'] },
  { name: 'Aqua', aliases: ['aqua', 'sanyo'] },
  { name: 'Sharp', aliases: ['sharp', 'shap'] },
  { name: 'Midea', aliases: ['midea', 'media'] },
  { name: 'Gree', aliases: ['gree'] },
  { name: 'Hitachi', aliases: ['hitachi'] },
  { name: 'Mitsubishi', aliases: ['mitsubishi', 'mitsu'] },
  { name: 'Funiki', aliases: ['funiki'] },
  { name: 'Nagakawa', aliases: ['nagakawa', 'naga'] },
  { name: 'Reetech', aliases: ['reetech'] },
  { name: 'Beko', aliases: ['beko'] },
  { name: 'Ariston', aliases: ['ariston'] },
  { name: 'Ferroli', aliases: ['ferroli'] },
  { name: 'Centon', aliases: ['centon'] },
  { name: 'Kangaroo', aliases: ['kangaroo'] },
  { name: 'Karofi', aliases: ['karofi'] },
  { name: 'Sunhouse', aliases: ['sunhouse'] },
  { name: 'Sanaky', aliases: ['sanaky'] },
  { name: 'Alaska', aliases: ['alaska'] },
];

export const STATIC_SERVICES: KnowledgeService[] = [
  {
    slug: 'sua-may-lanh',
    name: 'Sửa chữa máy lạnh',
    device: 'ac',
    summary: 'Kiểm tra máy không lạnh, lạnh yếu, chảy nước, báo mã lỗi, kêu lớn, tự ngắt và kiểm tra gas.',
    symptoms: [
      'Máy lạnh không lạnh hoặc lạnh yếu',
      'Dàn lạnh chảy nước',
      'Máy báo mã lỗi hoặc nháy đèn',
      'Máy kêu lớn, rung bất thường',
      'Máy tự ngắt khi đang chạy',
    ],
    inspection:
      'Ghi nhận mã lỗi và thời điểm xảy ra, kiểm tra nguồn cấp, luồng gió, đường thoát nước và hoạt động dàn nóng. Xác định nguyên nhân, trao đổi phương án sửa và chi phí trước khi làm rồi chạy thử sau khi hoàn tất.',
    costFactors:
      'Chi phí phụ thuộc nguyên nhân thực tế, linh kiện liên quan, công kiểm tra và điều kiện tiếp cận dàn nóng. Hạng mục vệ sinh, xử lý rò và nạp gas được tách riêng rõ ràng trong báo giá trước khi làm.',
    preparation:
      'Model máy, mã lỗi (nếu có), tình trạng không lạnh/chảy nước/tự ngắt và vị trí dàn nóng.',
    faqs: [
      {
        question: 'Máy lạnh không lạnh có phải lúc nào cũng thiếu gas?',
        answer:
          'Không. Lưới lọc bẩn, luồng gió bị cản, sai chế độ remote hoặc lỗi quạt/tụ/cảm biến/bo mạch đều có thể làm máy lạnh yếu. Cần đo kiểm thực tế trước khi quyết định nạp gas.',
      },
      {
        question: 'Cần cung cấp gì khi máy lạnh báo lỗi hoặc tự ngắt?',
        answer:
          'Bạn có thể ghi lại mã lỗi, hãng/model máy và thời điểm máy tự ngắt. Không nên tự tháo vỏ máy hay bật tắt liên tục nhiều lần.',
      },
      {
        question: 'Vì sao cần kiểm tra rò rỉ trước khi nạp gas máy lạnh?',
        answer:
          'Mạch gas là hệ thống kín. Nếu có điểm xì mà chưa xử lý, chỉ nạp thêm thì máy sẽ nhanh yếu lạnh trở lại. Kỹ thuật viên cần đo áp suất, kiểm tra mối nối/điểm rò và đúng loại gas theo nhãn máy (R32, R410A, R22).',
      },
    ],
  },
  {
    slug: 've-sinh-may-lanh',
    name: 'Vệ sinh máy lạnh',
    device: 'ac',
    summary: 'Làm sạch dàn lạnh, lưới lọc, quạt, kiểm tra dàn nóng và đường thoát nước định kỳ.',
    symptoms: [
      'Gió yếu, lưới lọc bám nhiều bụi',
      'Có mùi ẩm mốc khi bật máy',
      'Dàn lạnh cần làm sạch định kỳ',
    ],
    inspection:
      'Kiểm tra vận hành trước khi vệ sinh, che chắn bạt hứng sạch sẽ, làm sạch lưới lọc, dàn trao đổi nhiệt, quạt và thông đường thoát nước; kiểm tra lại luồng gió và vận hành sau khi hoàn tất.',
    costFactors:
      'Loại máy (treo tường, âm trần, tủ đứng), số lượng máy, mức độ bẩn, khả năng tiếp cận dàn nóng và phạm vi tháo lắp sẽ ảnh hưởng báo giá.',
    preparation: 'Số lượng máy, loại máy, tầng/vị trí dàn nóng và lần vệ sinh gần nhất.',
    faqs: [
      {
        question: 'Bao lâu nên vệ sinh máy lạnh định kỳ?',
        answer:
          'Gia đình thường vệ sinh khoảng 3–6 tháng/lần tùy tần suất dùng; phòng nhiều bụi, có trẻ nhỏ hoặc quán/văn phòng chạy nhiều giờ nên làm khoảng 2–3 tháng/lần.',
      },
      {
        question: 'Vệ sinh máy lạnh có xử lý hết lỗi không lạnh không?',
        answer:
          'Vệ sinh giúp xử lý hiệu quả khi bụi bẩn cản gió hoặc nghẹt thoát nước. Nếu lỗi do điện, linh kiện hoặc thiếu môi chất thì cần chẩn đoán sửa chữa riêng.',
      },
    ],
  },
  {
    slug: 'thao-di-doi-may-lanh',
    name: 'Tháo dỡ, di dời máy lạnh',
    device: 'ac',
    summary: 'Tháo máy khi chuyển nhà, chuyển trọ, trả mặt bằng hoặc di chuyển vị trí lắp đặt.',
    symptoms: [
      'Tháo máy khi chuyển nhà hoặc trả mặt bằng',
      'Chuyển máy sang phòng khác hoặc địa chỉ mới',
      'Di chuyển dàn nóng, dàn lạnh để sửa nhà',
      'Tháo máy để cất giữ',
    ],
    inspection:
      'Kiểm tra máy trước khi tháo, khóa/thu hồi môi chất đúng kỹ thuật theo tình trạng thiết bị, ngắt nguồn, tháo máy và bọc bảo vệ đầu ống, dây điện. Phần vận chuyển và lắp lại tại vị trí mới được khảo sát, báo giá riêng theo phạm vi công việc.',
    costFactors:
      'Tách rõ các phần tháo máy, bảo vệ/vận chuyển và lắp lại (nếu có). Vật tư dùng lại được hay cần thay mới phụ thuộc tình trạng ống đồng và vị trí lắp mới.',
    preparation: 'Model máy, tầng lắp đặt, địa chỉ tháo và địa chỉ lắp lại (nếu có).',
    faqs: [
      {
        question: 'Có nhận tháo máy lạnh mà chưa lắp lại ngay không?',
        answer:
          'Có. Kỹ thuật viên kiểm tra máy, tháo gọn, bảo vệ đầu ống và bàn giao đầy đủ các bộ phận để bạn cất giữ hoặc chuyển đi.',
      },
      {
        question: 'Di dời máy lạnh có bao gồm lắp lại không?',
        answer:
          'Bạn có thể chọn chỉ tháo máy, tháo + vận chuyển, hoặc tháo + di dời + lắp lại trọn phạm vi. Phần vật tư tại nơi mới được khảo sát và báo rõ trước khi làm.',
      },
    ],
  },
  {
    slug: 'lap-dat-may-lanh',
    name: 'Lắp đặt máy lạnh',
    device: 'ac',
    summary: 'Lắp máy lạnh mới hoặc máy đã qua sử dụng cho nhà ở, phòng trọ, cửa hàng tại Cần Thơ.',
    symptoms: [
      'Lắp máy lạnh mới',
      'Lắp lại máy đã qua sử dụng',
      'Thay máy cũ bằng máy mới',
      'Tư vấn vị trí dàn nóng, dàn lạnh và công suất phòng',
    ],
    inspection:
      'Khảo sát vị trí dàn lạnh/dàn nóng, giá đỡ, tuyến ống đồng, thoát nước và nguồn điện; thống nhất vật tư, lắp đặt, kiểm tra độ kín, hút chân không theo yêu cầu máy và chạy thử bàn giao.',
    costFactors:
      'Tách rõ công lắp với vật tư như ống đồng, bảo ôn, dây điện, ống thoát nước, giá đỡ, khoan tường và phương án thi công trên cao (nếu có).',
    preparation: 'Công suất/model máy, ảnh vị trí dự kiến, tầng lắp đặt và tình trạng ống chờ (nếu có).',
    faqs: [
      {
        question: 'Có thể dùng lại đường ống đồng cũ khi lắp máy lạnh không?',
        answer:
          'Cần kiểm tra kích thước ống, độ dày, độ kín và sự tương thích với loại gas/công suất máy mới trước khi quyết định dùng lại hay thay mới.',
      },
      {
        question: 'Chọn công suất máy lạnh theo diện tích phòng thế nào?',
        answer:
          'Tham khảo phổ biến: dưới 15m² thường dùng 1 HP, 15–20m² dùng 1.5 HP, 20–30m² dùng 2 HP, 30–40m² dùng 2.5 HP. Thực tế còn tùy trần cao, hướng nắng chiếu trực tiếp, số người và thiết bị tỏa nhiệt.',
      },
    ],
  },
  {
    slug: 'sua-may-giat',
    name: 'Sửa chữa máy giặt',
    device: 'washer',
    summary: 'Kiểm tra máy giặt cửa trên/cửa trước không vắt, không xả, không cấp nước, kẹt cửa, rung mạnh hoặc báo lỗi.',
    symptoms: [
      'Máy không vắt hoặc vắt yếu',
      'Không cấp nước hoặc không xả nước',
      'Máy rung lắc mạnh, kêu to',
      'Hiển thị mã lỗi hoặc không mở được cửa',
    ],
    inspection:
      'Ghi nhận loại máy, chương trình xảy ra lỗi và mã lỗi; kiểm tra cấp/xả nước, khóa cửa, cân bằng máy và bộ phận liên quan rồi báo phương án sửa trước khi thực hiện.',
    costFactors:
      'Phụ thuộc nhóm lỗi (cấp/xả nước, khóa cửa, cơ khí/giảm xóc, động cơ hoặc bo mạch) và loại máy cửa trên hay cửa trước.',
    preparation: 'Hãng/model máy, loại cửa trên hay cửa trước, mã lỗi và hiện tượng cụ thể.',
    faqs: [
      {
        question: 'Máy giặt không vắt cần kiểm tra gì?',
        answer:
          'Cần kiểm tra xem nước đã xả hết chưa, quần áo có bị dồn lệch lồng không, khóa cửa/công tắc nắp, bơm xả, dây curoa hoặc bo điều khiển. Không nên kết luận thay linh kiện khi chưa kiểm tra thực tế.',
      },
      {
        question: 'Máy giặt rung mạnh có phải lúc nào cũng hỏng giảm xóc?',
        answer:
          'Không nhất thiết. Chân máy đặt chưa cân, nền yếu hoặc đồ giặt bị xoắn lệch một bên cũng gây rung mạnh.',
      },
    ],
  },
  {
    slug: 've-sinh-may-giat',
    name: 'Vệ sinh máy giặt',
    device: 'washer',
    summary: 'Làm sạch lồng giặt, gioăng cửa, khay nước giặt và lọc cặn cho máy cửa trên và cửa trước.',
    symptoms: [
      'Lồng giặt có mùi hôi mốc',
      'Quần áo bám cặn bẩn, xơ vải sau khi giặt',
      'Gioăng cửa, khay nước giặt hoặc lọc cặn bẩn',
    ],
    inspection:
      'Kiểm tra vận hành máy trước, thống nhất mức độ tháo lắp phù hợp với model, ngắt nguồn, vệ sinh lồng giặt/gioăng/khay chứa/lọc cặn, lắp lại và chạy thử cấp xả nước.',
    costFactors:
      'Phụ thuộc loại máy cửa trên hay cửa trước, thiết kế tháo lắp của model và tình trạng cặn bẩn thực tế.',
    preparation: 'Loại máy cửa trên/cửa trước, hãng/model và thông báo nếu máy đang có lỗi xả/vắt.',
    faqs: [
      {
        question: 'Chế độ tự vệ sinh lồng giặt có thay thế hoàn toàn vệ sinh chuyên sâu không?',
        answer:
          'Chế độ tự vệ sinh giúp chăm sóc định kỳ, nhưng các vị trí như gioăng cao su cửa trước, khay bột giặt, lọc bơm xả và mặt ngoài lồng giặt lâu ngày vẫn dễ đóng cặn cần được kiểm tra làm sạch.',
      },
    ],
  },
  {
    slug: 'sua-tu-lanh',
    name: 'Sửa chữa tủ lạnh',
    device: 'fridge',
    summary: 'Xử lý tủ lạnh ngăn mát yếu lạnh, không đông đá, đóng tuyết, rò nước, kêu to hoặc hở gioăng.',
    symptoms: [
      'Ngăn mát yếu lạnh hoặc không mát',
      'Ngăn đông không đông đá',
      'Tủ đóng tuyết dày hoặc rò nước',
      'Tủ kêu to, rung bất thường',
    ],
    inspection:
      'Kiểm tra nhiệt độ từng ngăn, độ kín gioăng cửa, lưu thông gió, hệ thống xả đá, quạt dàn lạnh và chu trình làm lạnh trước khi đề xuất phương án sửa.',
    costFactors:
      'Phụ thuộc nguyên nhân thực tế (gioăng cửa, quạt, bộ xả đá, cảm biến, bo mạch hay hệ thống làm lạnh) và dòng tủ thường hay Inverter/Side-by-side.',
    preparation: 'Hãng/model tủ, ngăn nào yếu lạnh, có đóng tuyết/rò nước hay mã lỗi không.',
    faqs: [
      {
        question: 'Tủ lạnh yếu lạnh có phải hỏng block (máy nén) không?',
        answer:
          'Không nhất thiết. Gioăng cửa hở, xếp đồ che cửa gió, lỗi quạt gió, bộ xả đá hoặc cảm biến cũng làm tủ yếu lạnh. Cần kiểm tra trực tiếp trước khi kết luận thay block.',
      },
    ],
  },
  {
    slug: 'sua-dien-nuoc',
    name: 'Sửa chữa điện nước dân dụng',
    device: 'plumbing',
    summary: 'Khắc phục rò rỉ đường ống nước, thay vòi/van/bồn rửa, kiểm tra ổ cắm, công tắc và sự cố điện nước gia đình.',
    symptoms: [
      'Rò rỉ đường ống nước nổi hoặc âm tường',
      'Vòi nước, van khóa, bồn rửa rò hoặc hư hỏng',
      'Ổ cắm, công tắc, CB/aptomat bất thường',
      'Lắp mới hoặc thay thiết bị điện nước dân dụng',
    ],
    inspection:
      'Khảo sát vị trí và hiện trạng đường điện nước, cô lập nguồn điện/van nước an toàn, thống nhất vật tư và phương án thi công rồi kiểm tra vận hành sau khi hoàn tất.',
    costFactors:
      'Phụ thuộc đường ống/dây nổi hay âm tường, vị trí tiếp cận, công tháo mở và vật tư cần thay thế.',
    preparation: 'Mô tả vị trí rò/sự cố, đường nổi hay âm tường và ảnh khu vực cần sửa.',
    faqs: [
      {
        question: 'Có hỗ trợ kiểm tra tìm vị trí rò nước không?',
        answer:
          'Kỹ thuật viên khảo sát dấu hiệu rò, các điểm nối và tuyến ống tiếp cận được để trao đổi phương án kiểm tra và xử lý phù hợp với hiện trạng.',
      },
    ],
  },
  {
    slug: 'sua-lap-may-nuoc-uong-nong-lanh',
    name: 'Sửa lắp máy nước uống nóng lạnh',
    device: 'water-dispenser',
    summary: 'Sửa chữa, lắp đặt cây nước uống nóng lạnh không nóng, không lạnh, rò nước tại vòi hoặc bình chứa.',
    symptoms: [
      'Bên nóng hoặc bên lạnh không hoạt động',
      'Nước rò ở vòi hoặc thân bình',
      'Cần lắp đặt, di dời hoặc kiểm tra máy',
    ],
    inspection:
      'Kiểm tra nguồn cấp, công tắc nóng/lạnh, bình chứa, vòi và cụm làm nóng/lạnh theo cấu tạo máy rồi báo rõ phương án trước khi làm.',
    costFactors:
      'Phụ thuộc cấu tạo làm lạnh (chip điện tử hay block), loại bình úp/bình âm/tích hợp lọc và linh kiện cần thay.',
    preparation: 'Model máy, loại bình úp/bình âm/có lọc và mô tả chức năng đang lỗi.',
    faqs: [
      {
        question: 'Máy nước uống có điện nhưng không nóng hoặc không lạnh do đâu?',
        answer:
          'Thường cần kiểm tra công tắc riêng phía sau máy, rơ-le nhiệt, thanh đốt hoặc cụm làm lạnh/quạt tản nhiệt theo đúng model.',
      },
    ],
  },
  {
    slug: 'sua-lap-may-nuoc-nong-lanh-tam',
    name: 'Sửa lắp máy nước nóng lạnh tắm',
    device: 'water-heater',
    summary: 'Kiểm tra, sửa chữa và lắp đặt máy nước nóng tắm trực tiếp/gián tiếp, kiểm tra nguồn điện và chống giật ELCB.',
    symptoms: [
      'Nước không nóng hoặc nóng không ổn định',
      'Nước rò rỉ tại máy hoặc dây cấp',
      'Thiết bị chống giật ELCB nhảy hoặc báo bất thường',
    ],
    inspection:
      'Kiểm tra nguồn điện, dây tiếp địa, áp lực nước, đấu nối và bộ chống giật ELCB theo thiết kế của máy trước khi sửa hoặc lắp đặt.',
    costFactors:
      'Phụ thuộc loại máy trực tiếp hay gián tiếp, tình trạng nguồn điện/đường nước, vật tư đấu nối và linh kiện theo model.',
    preparation: 'Loại máy trực tiếp hay gián tiếp, hãng/model và biểu hiện bất thường.',
    faqs: [
      {
        question: 'Máy nước nóng tắm nhảy chống giật ELCB có nên bấm nút reset dùng tiếp không?',
        answer:
          'Không nên cố bật lại nhiều lần. ELCB nhảy là cơ chế bảo vệ khi nghi ngờ rò điện hoặc ẩm mạch. Hãy ngắt nguồn ở vị trí khô ráo và gọi kỹ thuật viên kiểm tra an toàn.',
      },
    ],
  },
];

export const STATIC_FAQS: KnowledgeFaq[] = [
  {
    question: 'Thợ có kiểm tra và báo giá trước khi sửa không?',
    answer:
      'Có. Kỹ thuật viên Điện Lạnh Minh Nhật kiểm tra tình trạng thực tế tại nhà, giải thích rõ nguyên nhân, phương án xử lý và chi phí trước. Chỉ tiến hành làm khi bạn đồng ý.',
  },
  {
    question: 'Minh Nhật phục vụ khu vực nào tại Cần Thơ?',
    answer:
      'Minh Nhật phục vụ tận nơi tại Ninh Kiều, Cái Răng, Bình Thủy, Ô Môn và hỗ trợ tư vấn, sắp xếp tuyến cho Thốt Nốt, Phong Điền, Thới Lai, Cờ Đỏ, Vĩnh Thạnh.',
  },
  {
    question: 'Giờ làm việc và thứ 7, Chủ nhật có làm không?',
    answer:
      'Điện Lạnh Minh Nhật tiếp nhận từ 7:30 đến 20:00, tất cả các ngày Thứ 2 đến Chủ nhật. Bạn có thể gọi 0939 370 109, nhắn Zalo hoặc để lại thông tin ngay trong khung chat để nhận tư vấn.',
  },
  {
    question: 'Chính sách bảo hành sau sửa chữa như thế nào?',
    answer:
      'Trước khi thực hiện, kỹ thuật viên sẽ trao đổi rõ hạng mục được bảo hành, thời hạn và điều kiện áp dụng theo từng công việc thực tế. Thông tin công việc được ghi nhận để hỗ trợ kịp thời khi bạn cần.',
  },
  {
    question: 'Mẹo tiết kiệm điện khi sử dụng máy lạnh là gì?',
    answer:
      'Nên cài nhiệt độ dễ chịu khoảng 25–27°C, đóng kín cửa và che rèm khi nắng gắt, không đặt đồ che cửa hút/thổi gió, dùng hẹn giờ khi ngủ và vệ sinh lưới lọc/máy định kỳ để máy trao đổi nhiệt hiệu quả hơn.',
  },
];

export const STATIC_ARTICLES: KnowledgeArticle[] = [
  {
    slug: 'meo-tiet-kiem-dien-khi-su-dung-may-lanh',
    title: 'Mẹo tiết kiệm điện khi sử dụng máy lạnh',
    excerpt: 'Cài nhiệt độ hợp lý, đóng kín phòng, che nắng, giữ thoáng cửa gió và vệ sinh định kỳ.',
    content:
      'Chọn chế độ Cool với nhiệt độ dễ chịu khoảng 25–27°C thay vì hạ quá thấp liên tục; đóng kín cửa, kéo rèm hạn chế nắng chiếu trực tiếp; không che cửa gió và vệ sinh lưới lọc định kỳ. Nếu máy chạy lâu vẫn không mát thì nên kiểm tra kỹ thuật thay vì nạp gas theo phỏng đoán.',
    serviceSlugs: ['ve-sinh-may-lanh', 'sua-may-lanh', 'lap-dat-may-lanh'],
  },
  {
    slug: 'dau-hieu-may-lanh-can-nap-gas',
    title: 'Dấu hiệu máy lạnh cần nạp gas',
    excerpt: 'Máy lạnh yếu chưa đủ kết luận thiếu gas; cần đo áp suất và kiểm tra rò rỉ trước khi nạp.',
    content:
      'Máy lạnh yếu hoặc đóng tuyết ống đồng chỉ là dấu hiệu cần kiểm tra, không đủ kết luận thiếu gas. Hệ thống gas là mạch kín nên cần kiểm tra mối nối, xử lý điểm rò (nếu có) và đối chiếu đúng loại môi chất theo nhãn máy (R32, R410A, R22) trước khi nạp.',
    serviceSlugs: ['sua-may-lanh'],
  },
];

/**
 * Curated real-world error codes for major appliance brands in Vietnam.
 * Used both as deterministic lookup and as grounded reference for LLM prompts.
 */
export const ERROR_CODE_ENTRIES: ErrorCodeEntry[] = [
  // --- MÁY LẠNH DAIKIN ---
  {
    code: 'U0',
    device: 'ac',
    brands: ['Daikin'],
    meaning: 'Cảnh báo thiếu môi chất (gas) hoặc áp suất bất thường trong mạch lạnh.',
    safeCheck: 'Tắt máy để tránh nóng máy nén; không tự mở van gas. Kỹ thuật viên cần đo áp suất và kiểm tra rò rỉ trước khi xử lý.',
  },
  {
    code: 'U4',
    device: 'ac',
    brands: ['Daikin'],
    meaning: 'Lỗi tín hiệu giao tiếp giữa dàn lạnh và dàn nóng (dây tín hiệu, nguồn dàn nóng hoặc bo mạch).',
    safeCheck: 'Thử tắt CB nguồn khoảng 5 phút rồi bật lại một lần. Nếu vẫn báo U4, cần thợ đo dây kết nối và kiểm tra bo dàn nóng/dàn lạnh.',
  },
  {
    code: 'A5',
    device: 'ac',
    brands: ['Daikin'],
    meaning: 'Bảo vệ chống đông đá dàn lạnh hoặc quá nhiệt do lưu thông gió kém/cảm biến.',
    safeCheck: 'Kiểm tra lưới lọc dàn lạnh có quá bẩn hoặc cửa gió bị cản không; tắt máy nghỉ nếu thấy bám tuyết.',
  },
  {
    code: 'A6',
    device: 'ac',
    brands: ['Daikin'],
    meaning: 'Lỗi mô-tơ quạt dàn lạnh (kẹt quạt, quá tải hoặc mạch điều khiển quạt).',
    safeCheck: 'Ngưng chạy máy để tránh cháy mô-tơ quạt; không tự chọc vật vào cánh quạt khi còn điện.',
  },
  {
    code: 'C4',
    device: 'ac',
    brands: ['Daikin'],
    meaning: 'Lỗi cảm biến nhiệt độ dàn trao đổi nhiệt dàn lạnh.',
    safeCheck: 'Cần kỹ thuật viên đo điện trở cảm biến và giắc cắm trên bo dàn lạnh.',
  },
  {
    code: 'C9',
    device: 'ac',
    brands: ['Daikin'],
    meaning: 'Lỗi cảm biến nhiệt độ gió hút (nhiệt độ phòng) tại dàn lạnh.',
    safeCheck: 'Thử ngắt nguồn 5 phút rồi mở lại một lần; nếu lặp lại cần đo kiểm cảm biến và mạch.',
  },
  {
    code: 'E5',
    device: 'ac',
    brands: ['Daikin'],
    meaning: 'Lỗi máy nén Inverter (quá tải, kẹt cơ, khóa van hoặc lỗi bo dàn nóng).',
    safeCheck: 'Tắt máy và không bật thử lặp lại nhiều lần để bảo vệ máy nén và bo công suất.',
  },
  {
    code: 'E6',
    device: 'ac',
    brands: ['Daikin'],
    meaning: 'Lỗi khởi động máy nén hoặc quá dòng máy nén.',
    safeCheck: 'Ngưng vận hành và kiểm tra nguồn điện nhà có bị sụt áp không trước khi gọi kỹ thuật viên đo kiểm.',
  },
  {
    code: 'E7',
    device: 'ac',
    brands: ['Daikin'],
    meaning: 'Lỗi mô-tơ quạt dàn nóng (kẹt cánh, hỏng mô-tơ hoặc bo dàn nóng).',
    safeCheck: 'Quan sát từ vị trí an toàn xem có vật cản quanh dàn nóng không; không tự trèo lên vị trí cao.',
  },
  {
    code: 'F3',
    device: 'ac',
    brands: ['Daikin'],
    meaning: 'Nhiệt độ đường ống đẩy máy nén tăng cao bất thường (có thể liên quan giải nhiệt kém, thiếu gas hoặc cảm biến).',
    safeCheck: 'Tắt máy để tránh quá nhiệt máy nén và hẹn kỹ thuật viên kiểm tra dàn nóng, cảm biến và áp suất gas.',
  },
  {
    code: 'H6',
    device: 'ac',
    brands: ['Daikin'],
    meaning: 'Cảm biến phát hiện máy nén không chạy hoặc khóa dòng bất thường.',
    safeCheck: 'Ngừng sử dụng và liên hệ kỹ thuật viên kiểm tra máy nén và bo dàn nóng.',
  },
  {
    code: 'L5',
    device: 'ac',
    brands: ['Daikin'],
    meaning: 'Lỗi quá dòng tức thời mạch Inverter/máy nén dàn nóng.',
    safeCheck: 'Tắt CB nguồn, không bật lại liên tục để tránh hư nặng thêm bo công suất.',
  },

  // --- MÁY LẠNH PANASONIC ---
  {
    code: 'H11',
    device: 'ac',
    brands: ['Panasonic'],
    meaning: 'Lỗi giao tiếp giữa dàn lạnh và dàn nóng (dây tín hiệu, nguồn hoặc bo mạch).',
    safeCheck: 'Ngắt CB 5 phút rồi bật lại thử một lần; nếu đèn Timer vẫn nháy và báo H11, cần thợ đo dây tín hiệu và bo mạch.',
  },
  {
    code: 'H14',
    device: 'ac',
    brands: ['Panasonic'],
    meaning: 'Lỗi cảm biến nhiệt độ phòng tại dàn lạnh.',
    safeCheck: 'Cần kỹ thuật viên đo cảm biến và kiểm tra giắc nối bo dàn lạnh.',
  },
  {
    code: 'H15',
    device: 'ac',
    brands: ['Panasonic'],
    meaning: 'Lỗi cảm biến nhiệt độ máy nén ở dàn nóng.',
    safeCheck: 'Cần thợ kiểm tra cảm biến máy nén và đường dây tại dàn nóng.',
  },
  {
    code: 'H16',
    device: 'ac',
    brands: ['Panasonic'],
    meaning: 'Dòng tiêu thụ dàn nóng thấp bất thường (thường liên quan thiếu gas, máy nén không chạy hoặc bo dàn nóng).',
    safeCheck: 'Tắt máy và hẹn kỹ thuật viên đo dòng, đo áp suất gas và kiểm tra rò rỉ.',
  },
  {
    code: 'H19',
    device: 'ac',
    brands: ['Panasonic'],
    meaning: 'Lỗi khóa/kẹt mô-tơ quạt dàn lạnh.',
    safeCheck: 'Tắt máy để bảo vệ mô-tơ quạt và bo mạch, sau đó gọi thợ kiểm tra.',
  },
  {
    code: 'H97',
    device: 'ac',
    brands: ['Panasonic'],
    meaning: 'Lỗi khóa mô-tơ quạt dàn nóng.',
    safeCheck: 'Tắt máy, kiểm tra từ xa xem dàn nóng có bị vật cản không; không tự trèo lên cao tháo máy.',
  },
  {
    code: 'H99',
    device: 'ac',
    brands: ['Panasonic'],
    meaning: 'Bảo vệ chống đóng băng dàn lạnh (thường do dàn quá bẩn, quạt yếu hoặc thiếu môi chất).',
    safeCheck: 'Kiểm tra lưới lọc có bám dày bụi không và tắt máy cho tan tuyết trước khi thợ kiểm tra.',
  },
  {
    code: 'F11',
    device: 'ac',
    brands: ['Panasonic'],
    meaning: 'Lỗi chuyển đổi chế độ nóng/lạnh (van đảo chiều trên máy 2 chiều hoặc bo mạch).',
    safeCheck: 'Kiểm tra remote đang đặt đúng chế độ Cool; nếu vẫn báo lỗi cần thợ kiểm tra.',
  },
  {
    code: 'F90',
    device: 'ac',
    brands: ['Panasonic'],
    meaning: 'Lỗi mạch PFC / bảo vệ nguồn điện áp cao ở bo dàn nóng.',
    safeCheck: 'Ngắt nguồn để bảo vệ bo Inverter và hẹn thợ đo nguồn điện và bo dàn nóng.',
  },
  {
    code: 'F91',
    device: 'ac',
    brands: ['Panasonic'],
    meaning: 'Bất thường chu trình làm lạnh (thường liên quan thiếu gas, nghẹt mạch hoặc van).',
    safeCheck: 'Tắt máy, không chạy ép; kỹ thuật viên sẽ kiểm tra rò rỉ và đo áp suất gas thực tế.',
  },
  {
    code: 'F93',
    device: 'ac',
    brands: ['Panasonic'],
    meaning: 'Bất thường tốc độ quay máy nén dàn nóng.',
    safeCheck: 'Tắt máy và liên hệ kỹ thuật viên kiểm tra máy nén và bo điều khiển.',
  },
  {
    code: 'F95',
    device: 'ac',
    brands: ['Panasonic'],
    meaning: 'Dàn nóng quá nhiệt (thường do dàn nóng quá bẩn, tản nhiệt bí hoặc quạt dàn nóng yếu).',
    safeCheck: 'Tắt máy cho nguội; kiểm tra xem dàn nóng có bị che kín lối thoát gió không và liên hệ tư vấn kiểm tra/vệ sinh.',
  },
  {
    code: 'F97',
    device: 'ac',
    brands: ['Panasonic'],
    meaning: 'Nhiệt độ máy nén quá cao (có thể do thiếu gas, dàn nóng bẩn hoặc lỗi máy nén).',
    safeCheck: 'Tắt máy ngay để bảo vệ máy nén và hẹn kỹ thuật viên kiểm tra.',
  },
  {
    code: 'F99',
    device: 'ac',
    brands: ['Panasonic'],
    meaning: 'Bảo vệ quá dòng DC mạch Inverter dàn nóng.',
    safeCheck: 'Ngắt CB nguồn, không bật thử lại nhiều lần để tránh hỏng nặng bo công suất.',
  },

  // --- MÁY LẠNH LG ---
  {
    code: 'CH01',
    device: 'ac',
    brands: ['LG'],
    meaning: 'Lỗi cảm biến nhiệt độ phòng tại dàn lạnh.',
    safeCheck: 'Thử tắt CB 5 phút rồi mở lại một lần; nếu lặp lại cần đo cảm biến và bo dàn lạnh.',
  },
  {
    code: 'CH02',
    device: 'ac',
    brands: ['LG'],
    meaning: 'Lỗi cảm biến đường ống dàn lạnh.',
    safeCheck: 'Cần kỹ thuật viên kiểm tra cảm biến ống đồng và giắc cắm.',
  },
  {
    code: 'CH05',
    device: 'ac',
    brands: ['LG'],
    meaning: 'Lỗi tín hiệu kết nối giữa dàn lạnh và dàn nóng.',
    safeCheck: 'Thử ngắt CB 5 phút rồi bật lại một lần; nếu vẫn báo CH05 cần thợ kiểm tra dây tín hiệu và bo mạch.',
  },
  {
    code: 'CH10',
    device: 'ac',
    brands: ['LG'],
    meaning: 'Lỗi quạt dàn lạnh chạy yếu hoặc không quay.',
    safeCheck: 'Tắt máy để tránh quá tải mô-tơ quạt và hẹn thợ kiểm tra.',
  },
  {
    code: 'CH21',
    device: 'ac',
    brands: ['LG'],
    meaning: 'Lỗi quá dòng/quá tải mạch công suất IPM dàn nóng.',
    safeCheck: 'Tắt nguồn máy và không bật lại liên tục; cần kỹ thuật viên kiểm tra bo dàn nóng và máy nén.',
  },
  {
    code: 'CH26',
    device: 'ac',
    brands: ['LG'],
    meaning: 'Lỗi máy nén Inverter không khởi động được hoặc quá dòng DC.',
    safeCheck: 'Ngưng chạy máy và liên hệ kỹ thuật viên kiểm tra điện áp nguồn, máy nén và bo công suất.',
  },
  {
    code: 'CH38',
    device: 'ac',
    brands: ['LG'],
    meaning: 'Cảnh báo thiếu môi chất (gas) hoặc rò rỉ gas trên máy lạnh LG.',
    safeCheck: 'Tắt máy và hẹn kỹ thuật viên đo áp suất, tìm và xử lý điểm rò trước khi nạp bổ sung.',
  },

  // --- MÁY LẠNH CASPER / MIDEA / GREE / SHARP / SAMSUNG ---
  {
    code: 'EL01',
    aliases: ['EL 01'],
    device: 'ac',
    brands: ['Casper', 'Midea'],
    meaning: 'Lỗi giao tiếp kết nối giữa dàn lạnh và dàn nóng.',
    safeCheck: 'Ngắt CB 5 phút rồi bật lại một lần; nếu còn báo EL01 cần thợ đo dây tín hiệu và kiểm tra bo.',
  },
  {
    code: 'EC',
    device: 'ac',
    brands: ['Midea', 'Casper'],
    meaning: 'Cảnh báo rò rỉ hoặc thiếu môi chất (gas), hoặc lỗi cảm biến/áp suất mạch lạnh.',
    safeCheck: 'Tắt máy để bảo vệ máy nén; kỹ thuật viên cần đo gas và kiểm tra điểm rò trước khi nạp.',
  },
  {
    code: 'E1',
    device: 'ac',
    brands: ['Casper', 'Midea', 'Gree', 'Sharp'],
    meaning: 'Thường liên quan lỗi cảm biến nhiệt độ phòng hoặc bảo vệ áp suất cao tùy hãng/model máy lạnh.',
    safeCheck: 'Thử tắt CB nguồn 5 phút rồi mở lại; nếu lặp lại cần thợ kiểm tra đúng theo model máy.',
  },
  {
    code: 'E3',
    device: 'ac',
    brands: ['Casper', 'Midea', 'Gree'],
    meaning: 'Thường liên quan lỗi tốc độ quạt dàn lạnh hoặc bảo vệ áp suất thấp/thiếu gas tùy model.',
    safeCheck: 'Kiểm tra lưới lọc không bị bít bẩn, tắt máy và hẹn kỹ thuật viên kiểm tra quạt và mạch lạnh.',
  },
  {
    code: 'E4',
    device: 'ac',
    brands: ['Casper', 'Midea', 'Gree'],
    meaning: 'Thường liên quan lỗi cảm biến dàn lạnh hoặc bảo vệ quá nhiệt đường đẩy máy nén.',
    safeCheck: 'Ngưng chạy máy và hẹn kỹ thuật viên đo cảm biến và kiểm tra tản nhiệt dàn nóng.',
  },
  {
    code: 'P0',
    device: 'ac',
    brands: ['Casper', 'Midea'],
    meaning: 'Lỗi bảo vệ mạch công suất Inverter (IPM) hoặc quá dòng máy nén.',
    safeCheck: 'Tắt CB nguồn, không bật thử lại nhiều lần và hẹn kỹ thuật viên đo kiểm.',
  },
  {
    code: 'P1',
    device: 'ac',
    brands: ['Casper', 'Midea'],
    meaning: 'Cảnh báo điện áp nguồn quá cao hoặc quá thấp.',
    safeCheck: 'Kiểm tra nguồn điện gia đình có bị chập chờn/yếu điện không; tắt máy chờ ổn định rồi kiểm tra lại.',
  },
  {
    code: 'E101',
    device: 'ac',
    brands: ['Samsung'],
    meaning: 'Lỗi giao tiếp giữa dàn lạnh và dàn nóng trên máy lạnh Samsung.',
    safeCheck: 'Thử ngắt CB 5 phút rồi bật lại; nếu vẫn báo E101 cần thợ đo dây tín hiệu và kiểm tra bo.',
  },
  {
    code: 'E154',
    device: 'ac',
    brands: ['Samsung'],
    meaning: 'Lỗi mô-tơ quạt dàn lạnh Samsung.',
    safeCheck: 'Ngừng vận hành để tránh hỏng nặng mô-tơ quạt và hẹn kỹ thuật viên kiểm tra.',
  },
  {
    code: 'E461',
    device: 'ac',
    brands: ['Samsung'],
    meaning: 'Lỗi khởi động máy nén Inverter trên máy lạnh Samsung.',
    safeCheck: 'Tắt nguồn máy và hẹn kỹ thuật viên kiểm tra máy nén và bo dàn nóng.',
  },
  {
    code: '01-04',
    aliases: ['0104'],
    device: 'ac',
    brands: ['Toshiba'],
    meaning: 'Lỗi mất kết nối tín hiệu giữa dàn lạnh và dàn nóng trên máy lạnh Toshiba.',
    safeCheck: 'Thử ngắt CB 5 phút rồi bật lại; nếu lỗi còn cần kiểm tra dây tín hiệu và bo mạch.',
  },

  // --- MÁY GIẶT LG ---
  {
    code: 'OE',
    device: 'washer',
    brands: ['LG', 'Samsung'],
    meaning: 'Lỗi không xả được nước (hoặc báo mực nước tràn ở một số dòng Samsung).',
    safeCheck: 'Kiểm tra ống xả phía sau có bị gập/nghẹt không và kiểm tra lọc rác bơm xả (ngắt điện trước khi mở, đặt khay hứng nước). Nếu vẫn lỗi, cần thợ kiểm tra bơm xả và cảm biến.',
  },
  {
    code: 'IE',
    device: 'washer',
    brands: ['LG'],
    meaning: 'Lỗi không cấp nước hoặc nước cấp quá yếu trong thời gian quy định.',
    safeCheck: 'Kiểm tra vòi nước đã mở hết chưa, nguồn nước nhà có yếu không và lưới lọc đầu van cấp có bám cặn không.',
  },
  {
    code: 'DE',
    aliases: ['DE1', 'DE2'],
    device: 'washer',
    brands: ['LG', 'Samsung'],
    meaning: 'Lỗi cửa máy giặt chưa đóng kín hoặc hỏng công tắc/khóa cửa.',
    safeCheck: 'Kiểm tra có quần áo kẹt ở mép cửa không rồi đóng lại dứt khoát. Nếu cửa đóng kín vẫn báo lỗi, cần kiểm tra công tắc khóa cửa.',
  },
  {
    code: 'UE',
    aliases: ['UB'],
    device: 'washer',
    brands: ['LG', 'Samsung'],
    meaning: 'Lỗi mất cân bằng lồng giặt khi vắt.',
    safeCheck: 'Tạm dừng máy, gỡ tơi quần áo bị cuộn dồn về một phía và kiểm tra 4 chân máy đặt cân bằng trên nền phẳng. Nếu máy trống vẫn báo lỗi, cần thợ kiểm tra bộ giảm xóc/cảm biến.',
  },
  {
    code: 'LE',
    device: 'washer',
    brands: ['LG', 'Samsung'],
    meaning: 'Lỗi khóa/quá tải động cơ (trên LG) hoặc cảnh báo rò nước (trên một số máy Samsung).',
    safeCheck: 'Giảm bớt lượng đồ quá nặng, rút điện khoảng 10 phút rồi thử lại; nếu vẫn báo LE hoặc thấy nước rò dưới gầm, ngưng dùng và gọi thợ.',
  },
  {
    code: 'PE',
    device: 'washer',
    brands: ['LG'],
    meaning: 'Lỗi cảm biến mực nước (phao áp lực) hoặc ống hơi cảm biến.',
    safeCheck: 'Thử rút điện 5–10 phút rồi bật lại; nếu lặp lại cần thợ đo phao áp lực và dây nối.',
  },
  {
    code: 'CL',
    device: 'washer',
    brands: ['LG'],
    meaning: 'Đây KHÔNG phải lỗi hư hỏng mà là chế độ Khóa trẻ em (Child Lock) đang bật.',
    safeCheck: 'Nhấn giữ tổ hợp nút có biểu tượng khóa trẻ em trên bảng điều khiển khoảng 3–5 giây để tắt chế độ CL.',
  },

  // --- MÁY GIẶT SAMSUNG ---
  {
    code: '4E',
    aliases: ['4C'],
    device: 'washer',
    brands: ['Samsung'],
    meaning: 'Lỗi cấp nước (nước không vào máy hoặc vào quá chậm).',
    safeCheck: 'Kiểm tra vòi cấp đã mở, áp lực nước ổn định và vệ sinh lưới lọc ngay đầu nối dây cấp nước.',
  },
  {
    code: '5E',
    aliases: ['5C'],
    device: 'washer',
    brands: ['Samsung'],
    meaning: 'Lỗi xả nước (nước thoát chậm hoặc không thoát được).',
    safeCheck: 'Kiểm tra ống xả không bị gập và vệ sinh lọc cặn bơm xả ở góc dưới phía trước máy (rút điện trước khi kiểm tra).',
  },
  {
    code: 'DC',
    aliases: ['DC1'],
    device: 'washer',
    brands: ['Samsung'],
    meaning: 'Lỗi cửa máy giặt mở hoặc công tắc khóa cửa không nhận tín hiệu.',
    safeCheck: 'Đóng chặt lại cửa chính/cửa phụ AddWash và kiểm tra không có đồ vướng ở gioăng cửa.',
  },
  {
    code: '3E',
    aliases: ['3C'],
    device: 'washer',
    brands: ['Samsung'],
    meaning: 'Lỗi động cơ hoặc cảm biến tốc độ động cơ.',
    safeCheck: 'Giảm bớt tải đồ nặng, rút điện 5 phút thử lại một lần; nếu lặp lại cần kỹ thuật viên kiểm tra động cơ và bo mạch.',
  },
  {
    code: 'LC',
    aliases: ['LE1'],
    device: 'washer',
    brands: ['Samsung'],
    meaning: 'Cảnh báo rò rỉ nước ở đáy máy hoặc lỗi ống xả đặt quá thấp.',
    safeCheck: 'Rút điện, khóa vòi nước và kiểm tra xem có nước chảy dưới gầm máy không; hẹn thợ kiểm tra ống và phớt.',
  },
  {
    code: 'SUD',
    aliases: ['5UD'],
    device: 'washer',
    brands: ['Samsung'],
    meaning: 'Cảnh báo quá nhiều bọt xà phòng trong lồng giặt (máy tự tạm dừng chờ tan bọt).',
    safeCheck: 'Chờ máy tự xử lý bọt, sau đó dùng đúng loại nước giặt cửa trước/giảm lượng bột giặt và vệ sinh lọc cặn.',
  },

  // --- MÁY GIẶT ELECTROLUX ---
  {
    code: 'E10',
    device: 'washer',
    brands: ['Electrolux'],
    meaning: 'Lỗi không cấp nước hoặc nước cấp quá yếu trên máy giặt Electrolux.',
    safeCheck: 'Kiểm tra vòi nước, áp lực nước và lưới lọc đầu van cấp nước.',
  },
  {
    code: 'E20',
    device: 'washer',
    brands: ['Electrolux'],
    meaning: 'Lỗi không xả được nước (tắc lọc rác, gập ống xả hoặc hỏng bơm xả).',
    safeCheck: 'Rút điện, kiểm tra ống xả không bị gập và kiểm tra lọc rác bơm xả; nếu nước vẫn không thoát cần thợ kiểm tra bơm.',
  },
  {
    code: 'E40',
    aliases: ['E41'],
    device: 'washer',
    brands: ['Electrolux'],
    meaning: 'Lỗi cửa máy giặt chưa đóng kín hoặc hỏng công tắc khóa cửa.',
    safeCheck: 'Mở ra kiểm tra không bị kẹt vải rồi đóng chắc tay; nếu vẫn báo E40 cần kiểm tra khóa cửa và mạch điều khiển.',
  },
  {
    code: 'EH0',
    aliases: ['EHO'],
    device: 'washer',
    brands: ['Electrolux'],
    meaning: 'Cảnh báo nguồn điện cấp không ổn định (điện yếu, chập chờn hoặc sai tần số).',
    safeCheck: 'Kiểm tra ổ cắm điện riêng cho máy (tránh cắm chung ổ chia yếu); nếu điện nhà ổn định mà vẫn báo EH0 cần thợ kiểm tra nguồn/bo.',
  },
  {
    code: 'EF0',
    aliases: ['EFO'],
    device: 'washer',
    brands: ['Electrolux'],
    meaning: 'Cảnh báo nhiều bọt xà phòng, nghẹt lọc xả hoặc rò rỉ nước xuống khay đáy.',
    safeCheck: 'Kiểm tra xem có rò nước dưới đáy máy hoặc dùng dư bột giặt không; rút điện nếu nghi rò nước và gọi kiểm tra.',
  },
  {
    code: 'E90',
    device: 'washer',
    brands: ['Electrolux'],
    meaning: 'Lỗi giao tiếp giữa bo hiển thị và bo mạch chính.',
    safeCheck: 'Thử rút điện 10 phút rồi cắm lại; nếu vẫn báo E90 cần kỹ thuật viên kiểm tra bo mạch.',
  },

  // --- MÁY GIẶT PANASONIC ---
  {
    code: 'U11',
    device: 'washer',
    brands: ['Panasonic'],
    meaning: 'Lỗi không xả được nước trên máy giặt Panasonic.',
    safeCheck: 'Kiểm tra ống xả có bị gập, đặt quá cao hay nghẹt cặn không; nếu vẫn báo U11 cần thợ kiểm tra van/bơm xả.',
  },
  {
    code: 'U12',
    device: 'washer',
    brands: ['Panasonic'],
    meaning: 'Lỗi nắp/cửa máy giặt đang mở hoặc công tắc cửa trục trặc.',
    safeCheck: 'Đóng kín nắp máy giặt; nếu đã đóng kín vẫn báo U12 cần kiểm tra công tắc nắp/khóa cửa.',
  },
  {
    code: 'U13',
    device: 'washer',
    brands: ['Panasonic'],
    meaning: 'Lỗi mất cân bằng lồng giặt khi vắt.',
    safeCheck: 'Dàn đều lại quần áo trong lồng và kiểm tra máy đặt cân bằng; nếu lặp lại liên tục cần kiểm tra ty treo/giảm xóc.',
  },
  {
    code: 'U14',
    device: 'washer',
    brands: ['Panasonic'],
    meaning: 'Lỗi không cấp nước vào máy giặt Panasonic.',
    safeCheck: 'Kiểm tra vòi nước đã mở, nguồn nước không cúp và vệ sinh lưới lọc đầu cấp nước.',
  },

  // --- MÁY GIẶT TOSHIBA / AQUA ---
  {
    code: 'E7-4',
    aliases: ['E74', 'E7-1', 'E71'],
    device: 'washer',
    brands: ['Toshiba'],
    meaning: 'Lỗi đếm từ / kẹt động cơ hoặc quá tải mạch điều khiển trên máy giặt Toshiba.',
    safeCheck: 'Giảm bớt đồ giặt nặng; nếu lỗi lặp lại cần kỹ thuật viên kiểm tra động cơ, cảm biến tốc độ và bo mạch.',
  },
  {
    code: 'E23',
    aliases: ['E21'],
    device: 'washer',
    brands: ['Toshiba'],
    meaning: 'Lỗi công tắc cửa/khóa nắp trên máy giặt Toshiba.',
    safeCheck: 'Kiểm tra nắp đã đóng kín chưa; nếu vẫn báo lỗi cần thợ kiểm tra khóa nắp và dây nối.',
  },
  {
    code: 'E1',
    device: 'washer',
    brands: ['Toshiba', 'Aqua'],
    meaning: 'Lỗi xả nước (ống xả nghẹt/gập hoặc hỏng van xả/bơm xả).',
    safeCheck: 'Kiểm tra ống xả không bị gập, tắc rác hoặc đặt cao quá mức quy định.',
  },
  {
    code: 'E2',
    device: 'washer',
    brands: ['Toshiba', 'Aqua'],
    meaning: 'Lỗi khóa nắp/cửa máy giặt chưa đóng kín hoặc hỏng công tắc cửa.',
    safeCheck: 'Đóng chắc nắp máy; nếu vẫn báo E2 cần kiểm tra công tắc cửa và mạch.',
  },
  {
    code: 'U3',
    aliases: ['U4'],
    device: 'washer',
    brands: ['Aqua'],
    meaning: 'Lỗi mất cân bằng lồng (U3) hoặc lỗi công tắc cửa (U4) trên máy giặt Aqua/Sanyo.',
    safeCheck: 'Sắp xếp lại quần áo đều trong lồng, kiểm tra cân bằng chân máy và đóng kín nắp.',
  },

  // --- TỦ LẠNH SAMSUNG / LG / PANASONIC / TOSHIBA ---
  {
    code: 'ER FF',
    aliases: ['ERFF', 'FF'],
    device: 'fridge',
    brands: ['LG'],
    meaning: 'Lỗi quạt gió ngăn đông (Freezer Fan) trên tủ lạnh LG, khiến khí lạnh không tuần hoàn đều.',
    safeCheck: 'Không nhồi đồ che khe gió ngăn đông; nếu quạt bị đóng tuyết kẹt hoặc hỏng mô-tơ cần thợ kiểm tra xả đá và quạt.',
  },
  {
    code: 'ER DH',
    aliases: ['ERDH', 'DH'],
    device: 'fridge',
    brands: ['LG'],
    meaning: 'Lỗi hệ thống xả đá (Defrost) trên tủ lạnh LG, dễ gây đóng tuyết dày và ngăn mát kém lạnh.',
    safeCheck: 'Không dùng dao hay vật nhọn cạy đá; cần kỹ thuật viên kiểm tra cảm biến, cầu chì nhiệt và điện trở xả đá.',
  },
  {
    code: 'ER CO',
    aliases: ['ERCO'],
    device: 'fridge',
    brands: ['LG'],
    meaning: 'Lỗi giao tiếp giữa bo mạch chính và màn hình hiển thị tủ lạnh LG.',
    safeCheck: 'Thử rút điện tủ 5–10 phút rồi cắm lại; nếu vẫn báo cần thợ kiểm tra dây bản lề cửa và bo mạch.',
  },
  {
    code: '22E',
    aliases: ['21E'],
    device: 'fridge',
    brands: ['Samsung'],
    meaning: 'Lỗi quạt gió ngăn mát (22E) hoặc quạt ngăn đông (21E) trên tủ lạnh Samsung.',
    safeCheck: 'Kiểm tra cửa đóng kín, không để thực phẩm che cửa gió; cần thợ kiểm tra quạt và tình trạng đóng tuyết.',
  },
  {
    code: '5E',
    device: 'fridge',
    brands: ['Samsung'],
    meaning: 'Lỗi cảm biến xả đá ngăn mát trên tủ lạnh Samsung.',
    safeCheck: 'Cần kỹ thuật viên đo cảm biến xả đá và kiểm tra hệ thống xả tuyết.',
  },
  {
    code: '83E',
    aliases: ['84E'],
    device: 'fridge',
    brands: ['Samsung'],
    meaning: 'Lỗi quá dòng hoặc kẹt máy nén Inverter (block) trên tủ lạnh Samsung.',
    safeCheck: 'Rút nguồn để tránh nóng block và liên hệ kỹ thuật viên kiểm tra bo Inverter và máy nén.',
  },
];

export function buildStaticKnowledgeSnapshot(): KnowledgeSnapshot {
  return {
    businessName: BUSINESS_DEFAULTS.businessName,
    phone: BUSINESS_DEFAULTS.phone,
    phoneDisplay: BUSINESS_DEFAULTS.phoneDisplay,
    address: BUSINESS_DEFAULTS.address,
    workHours: BUSINESS_DEFAULTS.workHours,
    workDays: BUSINESS_DEFAULTS.workDays,
    zaloUrl: BUSINESS_DEFAULTS.zaloUrl,
    services: STATIC_SERVICES,
    priorityDistricts: CAN_THO_DISTRICTS.filter((d) => d.tier === 'priority').map((d) => d.name),
    scheduledDistricts: CAN_THO_DISTRICTS.filter((d) => d.tier === 'scheduled').map((d) => d.name),
    faqs: STATIC_FAQS,
    articles: STATIC_ARTICLES,
  };
}

function normalizeForMatch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const AMBIGUOUS_SHORT_CODES = new Set(['FF', 'DH', 'CL', 'EC', 'PE', 'IE', 'OE', 'DE', 'UE', 'LE', 'DC', 'LC', 'UB', 'E1', 'E2', 'E3', 'E4', 'E5', 'E6', 'E7', 'U0', 'U3', 'U4', 'A5', 'A6', 'C4', 'C9', 'F3', 'H6', 'L5', 'P0', 'P1', '4E', '4C', '5E', '5C', '3E', '3C']);

export function findErrorCodeMatch(
  rawMessage: string,
  contextDevice?: ChatDevice,
  contextBrand?: string,
): { entry: ErrorCodeEntry; ambiguousDevices?: ChatDevice[] } | null {
  const upperRaw = rawMessage.toUpperCase();
  const normalized = normalizeForMatch(rawMessage);
  const hasErrorCue =
    /\b(loi|ma loi|bao loi|hien thi|nhay den|code|error|hien chu|bao chu|man hinh bao|hien ma)\b/.test(
      normalized,
    );

  const candidates: Array<{ entry: ErrorCodeEntry; score: number }> = [];

  for (const entry of ERROR_CODE_ENTRIES) {
    const tokens = [entry.code, ...(entry.aliases ?? [])];
    let matchedToken = false;

    for (const token of tokens) {
      const upperToken = token.toUpperCase();
      // Avoid matching short 2-letter common Vietnamese words like "de" (để), "le" (lẻ), "co" (có), "dh" (điều hòa)
      // unless there is an explicit error cue OR the token is written in ALL-CAPS with clear boundary OR contains digits/hyphen/space.
      const hasDigitOrStructure = /\d|-|\s/.test(upperToken);
      const isPureLetters = /^[A-Z]{2,3}$/.test(upperToken);

      if (isPureLetters) {
        const rawRegex = new RegExp(`(?<![A-Za-z0-9])${upperToken}(?![A-Za-z0-9])`);
        const caseInsensitiveRegex = new RegExp(`(?<![A-Za-z0-9])${upperToken}(?![A-Za-z0-9])`, 'i');
        // Special guard: "dh" lowercase is very common abbreviation for "điều hòa"
        if (upperToken === 'DH' && !/\bER\s*DH\b/i.test(rawMessage) && !(hasErrorCue && rawRegex.test(rawMessage))) {
          continue;
        }
        if (rawRegex.test(rawMessage)) {
          // Exact uppercase in original text (e.g., "máy giặt LG OE", "báo DE")
          if (hasErrorCue || contextDevice === entry.device || upperToken.length >= 3 || /\b(lg|samsung|electrolux|toshiba|panasonic|daikin|casper|midea)\b/i.test(rawMessage)) {
            matchedToken = true;
          }
        } else if (hasErrorCue && caseInsensitiveRegex.test(rawMessage)) {
          // Only match lowercase pure-letter codes right after an explicit error phrase like "báo lỗi oe", "lỗi de"
          const afterCueRegex = new RegExp(
            `(?:m[aã]\\s*l[oỗ]i|b[aá]o\\s*l[oỗ]i|l[oỗ]i|code|error|b[aá]o|hi[eể]n)\\s+[:#-]?\\s*${upperToken}(?![A-Za-z0-9])`,
            'i',
          );
          if (afterCueRegex.test(rawMessage)) {
            matchedToken = true;
          }
        }
      } else if (hasDigitOrStructure) {
        const escaped = upperToken.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
        const regex = new RegExp(`(?<![A-Z0-9])${escaped}(?![A-Z0-9])`);
        if (regex.test(upperRaw)) {
          // Guard against "4c" / "5e" / "22e" colliding with random text unless error cue or appliance context
          if (!AMBIGUOUS_SHORT_CODES.has(upperToken) || hasErrorCue || Boolean(contextDevice) || Boolean(contextBrand)) {
            matchedToken = true;
          }
        }
      }

      if (matchedToken) break;
    }

    if (!matchedToken) continue;

    let score = 10;
    if (contextDevice && entry.device === contextDevice) score += 20;
    if (
      contextBrand &&
      entry.brands.some((b) => b.toLowerCase() === contextBrand.toLowerCase())
    ) {
      score += 25;
    }
    if (hasErrorCue) score += 5;
    candidates.push({ entry, score });
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.score - a.score);

  const top = candidates[0];
  const sameTopScoreDevices = [
    ...new Set(candidates.filter((c) => c.score === top.score).map((c) => c.entry.device)),
  ];

  return {
    entry: top.entry,
    ambiguousDevices: sameTopScoreDevices.length > 1 ? sameTopScoreDevices : undefined,
  };
}

export type RetrievedKnowledgeItem = {
  kind: 'service' | 'faq' | 'article';
  title: string;
  body: string;
  serviceSlug?: string;
  score: number;
};

const STOP_WORDS = new Set([
  'la',
  'gi',
  'co',
  'khong',
  'duoc',
  'khong',
  'cho',
  'minh',
  'ban',
  'anh',
  'chi',
  'em',
  'toi',
  'cua',
  'va',
  'hay',
  'thi',
  'bi',
  'nen',
  'can',
  'khi',
  'nhu',
  'the',
  'nao',
  'sao',
  'voi',
  'trong',
  'ngoai',
  'nay',
  'do',
  'mot',
  'cac',
  'nhung',
  'de',
  'tu',
  'tai',
  'ben',
  'nha',
]);

function tokenize(text: string): string[] {
  return normalizeForMatch(text)
    .split(' ')
    .filter((token) => token.length >= 2 && !STOP_WORDS.has(token));
}

export function retrieveKnowledgeSnippets(
  query: string,
  snapshot: KnowledgeSnapshot,
  preferredServiceSlug?: string,
  limit = 4,
): RetrievedKnowledgeItem[] {
  const queryNorm = normalizeForMatch(query);
  const queryTokens = [...new Set(tokenize(query))];
  if (queryTokens.length === 0 && !preferredServiceSlug) return [];

  const pool: Array<Omit<RetrievedKnowledgeItem, 'score'> & { searchText: string }> = [];

  for (const service of snapshot.services) {
    pool.push({
      kind: 'service',
      title: service.name,
      serviceSlug: service.slug,
      body: `${service.summary} Quy trình: ${service.inspection} Yếu tố báo giá: ${service.costFactors}`,
      searchText: `${service.name} ${service.summary} ${service.symptoms.join(' ')} ${service.inspection} ${service.costFactors}`,
    });
    for (const faq of service.faqs) {
      pool.push({
        kind: 'faq',
        title: faq.question,
        serviceSlug: service.slug,
        body: faq.answer,
        searchText: `${service.name} ${faq.question} ${faq.answer}`,
      });
    }
  }

  for (const faq of snapshot.faqs) {
    pool.push({
      kind: 'faq',
      title: faq.question,
      serviceSlug: faq.serviceSlug,
      body: faq.answer,
      searchText: `${faq.question} ${faq.answer}`,
    });
  }

  for (const article of snapshot.articles) {
    pool.push({
      kind: 'article',
      title: article.title,
      serviceSlug: article.serviceSlugs[0],
      body: article.content || article.excerpt,
      searchText: `${article.title} ${article.excerpt} ${article.content}`,
    });
  }

  const scored: RetrievedKnowledgeItem[] = [];
  for (const item of pool) {
    const hay = normalizeForMatch(item.searchText);
    const titleNorm = normalizeForMatch(item.title);
    let score = 0;

    for (const token of queryTokens) {
      if (titleNorm.includes(token)) score += 3;
      else if (hay.includes(token)) score += 1.2;
    }

    if (queryNorm.length >= 8 && hay.includes(queryNorm)) {
      score += 6;
    }
    if (preferredServiceSlug && item.serviceSlug === preferredServiceSlug) {
      score += 2.5;
    }

    if (score >= 3) {
      scored.push({
        kind: item.kind,
        title: item.title,
        body: item.body,
        serviceSlug: item.serviceSlug,
        score,
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);

  const unique: RetrievedKnowledgeItem[] = [];
  const seenTitles = new Set<string>();
  for (const item of scored) {
    const key = normalizeForMatch(item.title);
    if (seenTitles.has(key)) continue;
    seenTitles.add(key);
    unique.push(item);
    if (unique.length >= limit) break;
  }

  return unique;
}
