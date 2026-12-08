export const strings = {
  appName: 'طلباتنا',
  greeting: 'أهلاً وسهلاً',
  arabicDigits: '٠١٢٣٤٥٦٧٨٩',
  unitKilo: 'كيلو',
  unitCount: 'عدد',
  unitBox: 'علبة',
  unitBottle: 'زجاجة',
  unitBag: 'كيس',
  unitBunch: 'ربطة',
  unitLiter: 'لتر',
  qtyQuarter: 'ربع',
  qtyHalf: 'نص',
  qtyThreeQuarters: '٣ ربع',
  qtyAndQuarter: 'وربع',
  qtyAndHalf: 'ونص',
  qtyAndThreeQuarters: 'و٣ ربع',
  cartTab: 'السلة',
  addTab: 'أضف',
  settings: 'الإعدادات',
  close: 'قفل',
  offline: 'غير متصل',
  updateRequired: 'في تحديث جديد للتطبيق',
  updateNow: 'تحديث',
  loading: 'لحظة',
  createFamily: 'إنشاء العيلة',
  setupKey: 'مفتاح الإعداد',
  yourName: 'اسمك',
  namePlaceholder: 'اكتب اسمك',
  createAction: 'إنشاء',
  joinFamily: 'الانضمام للعيلة',
  joinAction: 'دخول',
  familyCreated: 'تم إنشاء العيلة',
  familyLink: 'رابط العيلة',
  continueAction: 'متابعة',
  theme: 'المظهر',
  themeSystem: 'النظام',
  themeLight: 'فاتح',
  themeDark: 'غامق',
  errorGeneric: 'حصلت مشكلة، جرب تاني',
  errorOffline: 'مفيش اتصال بالإنترنت',
  addSearch: 'دوّر على صنف',
  addSearchPlaceholder: 'اكتب اسم الحاجة',
  addFrequent: 'دايماً بنجيب',
  addLess: 'أقل',
  addMore: 'أكثر',
  addAction: 'أضف',
  addInCart: 'في السلة:',
  addNoMatch: 'مفيش صنف بالاسم ده',
  addNewItem: 'ضيفه كصنف جديد',
  addCreated: 'تمت إضافة الصنف',
  toastAdded: 'تم الإضافة',
  toastShowCart: 'وريني السلة',
} as const;

const serverErrorCodes = [
  'family_exists',
  'invalid_setup_key',
  'setup_not_configured',
  'invalid_link',
  'invalid_name',
  'invalid_body',
  'invalid_member',
  'member_not_found',
  'last_member',
  'unauthorized',
  'update_required',
  'internal_error',
] as const;

type ServerErrorCode = (typeof serverErrorCodes)[number];

const serverErrorMessages: Record<ServerErrorCode, string> = {
  family_exists: 'العيلة موجودة بالفعل',
  invalid_setup_key: 'مفتاح الإعداد غير صحيح',
  setup_not_configured: 'الإعداد مش مكتمل على السيرفر',
  invalid_link: 'رابط العيلة غير صحيح',
  invalid_name: 'الاسم غير صحيح',
  invalid_body: 'الطلب غير صحيح',
  invalid_member: 'العضو مش موجود',
  member_not_found: 'العضو مش موجود',
  last_member: 'مينفعش آخر فرد في العيلة يمشي',
  unauthorized: 'الجلسة انتهت',
  update_required: strings.updateRequired,
  internal_error: 'حصلت مشكلة في السيرفر',
};

export function errorMessage(code: string | undefined): string {
  return code !== undefined && isServerErrorCode(code)
    ? serverErrorMessages[code]
    : strings.errorGeneric;
}

function isServerErrorCode(code: string): code is ServerErrorCode {
  return (serverErrorCodes as readonly string[]).includes(code);
}
