import { FAQS } from '@minhnhat/shared';
import { blogContent } from '@/lib/content/blog-content';
import { serviceDetails } from '@/lib/content/service-details';
import { serviceSearchContent } from '@/lib/content/service-search-content';
import { serviceCards, siteContent } from '@/lib/content/site-content';
import type { ChatDevice } from './types';

export type DistrictEntry = {
  name: string;
  slug: string;
  tier: 'priority' | 'scheduled';
  aliases: string[];
};

export type ErrorCodeEntry = {
  code: string;
  aliases?: string[];
  device: ChatDevice;
  brands: string[];
  meaning: string;
  safeCheck: string;
};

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

export const ERROR_CODE_ENTRIES: ErrorCodeEntry[] = [
  // AC Daikin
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
    meaning: 'Nhiệt độ đường ống đẩy máy nén tăng cao bất thường (giải nhiệt kém, thiếu gas hoặc cảm biến).',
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

  // AC Panasonic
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
    meaning: 'Bảo vệ chống đóng băng dàn lạnh (dàn quá bẩn, quạt yếu hoặc thiếu môi chất).',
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
    safeCheck: 'Tắt máy cho nguội; kiểm tra xem dàn nóng có bị che kín lối thoát gió không và hẹn kiểm tra/vệ sinh.',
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

  // AC LG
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

  // AC Casper / Midea / Gree / Sharp / Samsung / Toshiba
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

  // Washer LG / Samsung / Electrolux / Panasonic / Toshiba / Aqua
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
    safeCheck: 'Tạm dừng máy, gỡ tơi quần áo bị cuộn dồn về một phía và kiểm tra 4 chân máy đặt cân bằng trên nền phẳng.',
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
    safeCheck: 'Đóng chặt lại cửa chính/cửa phụ và kiểm tra không có đồ vướng ở gioăng cửa.',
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
    safeCheck: 'Kiểm tra ổ cắm điện riêng cho máy; nếu điện nhà ổn định mà vẫn báo EH0 cần thợ kiểm tra nguồn/bo.',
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

  // Fridge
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

const AMBIGUOUS_SHORT_CODES = new Set([
  'FF', 'DH', 'CL', 'EC', 'PE', 'IE', 'OE', 'DE', 'UE', 'LE', 'DC', 'LC', 'UB',
  'E1', 'E2', 'E3', 'E4', 'E5', 'E6', 'E7', 'U0', 'U3', 'U4', 'A5', 'A6', 'C4',
  'C9', 'F3', 'H6', 'L5', 'P0', 'P1', '4E', '4C', '5E', '5C', '3E', '3C',
]);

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
      const hasDigitOrStructure = /\d|-|\s/.test(upperToken);
      const isPureLetters = /^[A-Z]{2,3}$/.test(upperToken);

      if (isPureLetters) {
        const rawRegex = new RegExp(`(?<![A-Za-z0-9])${upperToken}(?![A-Za-z0-9])`);
        const caseInsensitiveRegex = new RegExp(`(?<![A-Za-z0-9])${upperToken}(?![A-Za-z0-9])`, 'i');
        if (upperToken === 'DH' && !/\bER\s*DH\b/i.test(rawMessage) && !(hasErrorCue && rawRegex.test(rawMessage))) {
          continue;
        }
        if (rawRegex.test(rawMessage)) {
          if (
            hasErrorCue ||
            contextDevice === entry.device ||
            upperToken.length >= 3 ||
            /\b(lg|samsung|electrolux|toshiba|panasonic|daikin|casper|midea)\b/i.test(rawMessage)
          ) {
            matchedToken = true;
          }
        } else if (hasErrorCue && caseInsensitiveRegex.test(rawMessage)) {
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
    if (contextBrand && entry.brands.some((b) => b.toLowerCase() === contextBrand.toLowerCase())) {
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

export function getServiceMetadata(slug?: string) {
  if (!slug) return undefined;
  const card = serviceCards.find((s) => s.slug === slug);
  const detail = serviceDetails[slug];
  const search = serviceSearchContent[slug];
  if (!card && !detail) return undefined;
  return {
    slug,
    name: card?.title ?? card?.name ?? slug,
    inspection: detail?.inspection ?? '',
    costFactors:
      search?.costFactors ??
      'Kỹ thuật viên khảo sát thực tế, trao đổi rõ phương án và chi phí trước khi thực hiện.',
    preparation: search?.preparation ?? '',
  };
}

const STOP_WORDS = new Set([
  'la', 'gi', 'co', 'khong', 'duoc', 'cho', 'minh', 'ban', 'anh', 'chi', 'em',
  'toi', 'cua', 'va', 'hay', 'thi', 'bi', 'nen', 'can', 'khi', 'nhu', 'the',
  'nao', 'sao', 'voi', 'trong', 'ngoai', 'nay', 'do', 'mot', 'cac', 'nhung',
  'de', 'tu', 'tai', 'ben', 'nha',
]);

export function searchLocalKnowledge(
  query: string,
  preferredServiceSlug?: string,
): { body: string; serviceSlug?: string; score: number } | null {
  const queryNorm = normalizeForMatch(query);
  const queryTokens = [
    ...new Set(
      queryNorm
        .split(' ')
        .filter((token) => token.length >= 2 && !STOP_WORDS.has(token)),
    ),
  ];
  if (queryTokens.length === 0) return null;

  const pool: Array<{ title: string; body: string; serviceSlug?: string }> = [];

  for (const faq of FAQS) {
    pool.push({ title: faq.question, body: faq.answer });
  }
  for (const [slug, detail] of Object.entries(serviceDetails)) {
    for (const faq of detail.faqs) {
      pool.push({ title: faq.question, body: faq.answer, serviceSlug: slug });
    }
  }
  for (const article of Object.values(blogContent)) {
    for (const section of article.sections) {
      pool.push({
        title: section.title,
        body: section.paragraphs[0] ?? '',
        serviceSlug: article.services[0],
      });
    }
  }

  let best: { body: string; serviceSlug?: string; score: number } | null = null;
  for (const item of pool) {
    const titleNorm = normalizeForMatch(item.title);
    const bodyNorm = normalizeForMatch(item.body);
    let score = 0;
    for (const token of queryTokens) {
      if (titleNorm.includes(token)) score += 3;
      else if (bodyNorm.includes(token)) score += 1.2;
    }
    if (queryNorm.length >= 8 && (titleNorm.includes(queryNorm) || bodyNorm.includes(queryNorm))) {
      score += 6;
    }
    if (preferredServiceSlug && item.serviceSlug === preferredServiceSlug) {
      score += 2.5;
    }
    if (score >= 4 && (!best || score > best.score)) {
      best = { body: item.body, serviceSlug: item.serviceSlug, score };
    }
  }

  return best;
}

export const CLIENT_BUSINESS_INFO = {
  businessName: 'Điện Lạnh Minh Nhật',
  phone: siteContent.phone.replace(/\D/g, ''),
  phoneDisplay: siteContent.phoneDisplay,
  address: siteContent.address,
  workHours: siteContent.workHours,
  workDays: siteContent.workDays,
  priorityDistricts: CAN_THO_DISTRICTS.filter((d) => d.tier === 'priority').map((d) => d.name),
  scheduledDistricts: CAN_THO_DISTRICTS.filter((d) => d.tier === 'scheduled').map((d) => d.name),
};
