// Everything the page says, in both languages. {x} is filled in by say().

export const TEXT = {
  en: {
    title: 'Walk through design 1405', lead: 'Walk in from the street, open doors, climb the stairs, ride the lift.',
    who: 'Who is walking?', adult: 'Adult', child: 'Child', wheelchair: 'Wheelchair user',
    adultNote: 'eye height 1.60 m', childNote: 'eye height 1.10 m', wheelchairNote: 'eye height 1.20 m, takes the lift',
    start: 'Start walking', resume: 'Back to the walk', loading: 'Loading the building', loadingPart: 'Loading the building: {n}%', preparing: 'Preparing the rooms',
    keysTitle: 'Keys', keyMove: 'walk', keyLook: 'look around', keyTurn: 'turn', keyRun: 'faster', keyUse: 'door or lift', keyView: 'eyes or behind', keyMap: 'map', keyLight: 'day or evening', keyPause: 'pause',
    mouse: 'mouse', touchHelp: 'Left thumb walks, right thumb looks around. Buttons appear for doors and the lift.',
    paused: 'Paused', places: 'Go to a place', light: 'Light', day: 'Day', evening: 'Evening', view: 'View', third: 'From behind', first: 'Through the eyes',
    settings: 'Settings', mouseSpeed: 'Look speed', quality: 'Picture quality', auto: 'Automatic', low: 'Low', medium: 'Medium', high: 'High', language: 'Language', showMap: 'Show the map',
    menu: 'Menu', openDoor: 'Open the door', shutDoor: 'Close the door', callLift: 'Call the lift', openLift: 'Open the lift', liftComing: 'The lift is on its way',
    stepIn: 'Come further in: the doors wait for you', chooseFloor: 'Choose a floor', goingTo: 'Going to {x}', doorsOpen: 'Open doors', doorsShut: 'Close doors', liftPanel: 'Lift buttons',
    run: 'Faster', clickToLook: 'Click the picture to look around with the mouse', cannotPass: 'The stair is not passable with a wheelchair. Take the lift.',
    stepBlocks: 'A step of {n} cm is in the way of the wheelchair.', stepStart: 'In the 3D model there is a step of {n} cm at the street door, so the wheelchair starts inside.',
    percent: '{n}%', otherPlaces: 'Other places', errorMemory: 'This device ran out of graphics memory. Reload: the walk then uses a simpler picture.', errorGone: 'The building’s files could not be found. Please try again later.',
    endOfModel: 'The 3D model ends here.', loadingFloor: 'Loading {x} …', loadFailed: 'A part of the building could not be loaded. Trying again.', unstuck: 'You were freed.',
    respawned: 'You were put back on the last safe floor.', noSpace: 'There is no room to stand there with this body.', map: 'Floor map: {x}', street: 'Outside',
    errorTitle: 'The walk cannot start', errorLoad: 'The building could not be loaded.', errorMissing: 'The building’s files are not in the folder “{x}”. Make them with the exporter, or open the plain test scene.', testScene: 'Open the test scene',
    errorGraphics: 'The graphics stopped. Reload the page to go on.', reload: 'Reload', details: 'Details', assumed: 'Body sizes are ordinary sizes assumed for this walk.', skip: 'Walk view. Use the keys to move, Escape for the menu.',
    testNote: 'Plain test scene, not the real model',
  },
  fa: {
    title: 'قدم‌زدن در طرح ۱۴۰۵', lead: 'از خیابان وارد شوید، درها را باز کنید، از پله بالا بروید، سوار آسانسور شوید.',
    who: 'چه کسی راه می‌رود؟', adult: 'بزرگ‌سال', child: 'کودک', wheelchair: 'کاربر ویلچر',
    adultNote: 'ارتفاع چشم ۱٫۶۰ متر', childNote: 'ارتفاع چشم ۱٫۱۰ متر', wheelchairNote: 'ارتفاع چشم ۱٫۲۰ متر، با آسانسور می‌رود',
    start: 'شروع', resume: 'ادامهٔ راه', loading: 'بارگذاری ساختمان', loadingPart: 'بارگذاری ساختمان: {n}٪', preparing: 'آماده‌کردن اتاق‌ها',
    keysTitle: 'کلیدها', keyMove: 'راه‌رفتن', keyLook: 'نگاه به اطراف', keyTurn: 'چرخیدن', keyRun: 'تندتر', keyUse: 'در یا آسانسور', keyView: 'از چشم یا از پشت', keyMap: 'نقشه', keyLight: 'روز یا عصر', keyPause: 'مکث',
    mouse: 'ماوس', touchHelp: 'با شست چپ راه بروید و با شست راست به اطراف نگاه کنید. دکمهٔ درها و آسانسور خودش ظاهر می‌شود.',
    paused: 'مکث', places: 'رفتن به یک جا', light: 'نور', day: 'روز', evening: 'عصر', view: 'دید', third: 'از پشت سر', first: 'از چشم خودم',
    settings: 'تنظیمات', mouseSpeed: 'سرعت چرخش نگاه', quality: 'کیفیت تصویر', auto: 'خودکار', low: 'کم', medium: 'متوسط', high: 'زیاد', language: 'زبان', showMap: 'نمایش نقشه',
    menu: 'منو', openDoor: 'باز کردن در', shutDoor: 'بستن در', callLift: 'صدا زدن آسانسور', openLift: 'باز کردن آسانسور', liftComing: 'آسانسور در راه است',
    stepIn: 'کمی جلوتر بیایید: درها منتظر شما هستند', chooseFloor: 'طبقه را انتخاب کنید', goingTo: 'به سوی {x}', doorsOpen: 'باز کردن درها', doorsShut: 'بستن درها', liftPanel: 'دکمه‌های آسانسور',
    run: 'تندتر', clickToLook: 'برای نگاه به اطراف با ماوس، روی تصویر کلیک کنید', cannotPass: 'با ویلچر نمی‌شود از پله رفت. از آسانسور استفاده کنید.',
    stepBlocks: 'یک پلهٔ {n} سانتی‌متری جلوی ویلچر است.', stepStart: 'در مدل سه‌بعدی جلوی در خیابان یک پلهٔ {n} سانتی‌متری هست؛ برای همین ویلچر از داخل شروع می‌کند.',
    percent: '{n}٪', otherPlaces: 'جاهای دیگر', errorMemory: 'حافظهٔ گرافیکی این دستگاه پر شد. دوباره بارگذاری کنید؛ برنامه این بار با تصویر ساده‌تری کار می‌کند.', errorGone: 'فایل‌های ساختمان پیدا نشد. لطفاً بعداً دوباره امتحان کنید.',
    endOfModel: 'مدل سه‌بعدی همین‌جا تمام می‌شود.', loadingFloor: 'بارگذاری {x} …', loadFailed: 'بخشی از ساختمان بارگذاری نشد. دوباره تلاش می‌شود.', unstuck: 'راهتان باز شد.',
    respawned: 'به آخرین جای امن برگشتید.', noSpace: 'با این اندازهٔ بدن آنجا جا برای ایستادن نیست.', map: 'نقشهٔ طبقه: {x}', street: 'بیرون',
    errorTitle: 'برنامه شروع نشد', errorLoad: 'ساختمان بارگذاری نشد.', errorMissing: 'فایل‌های ساختمان در پوشهٔ «{x}» نیست. آن‌ها را با برنامهٔ خروجی‌گیری بسازید یا صحنهٔ سادهٔ آزمایشی را باز کنید.', testScene: 'باز کردن صحنهٔ آزمایشی',
    errorGraphics: 'تصویر از کار افتاد. برای ادامه، صفحه را دوباره بارگذاری کنید.', reload: 'بارگذاری دوباره', details: 'جزئیات', assumed: 'اندازه‌های بدن، اندازه‌های معمولی و فرضی‌اند.', skip: 'نمای راه‌رفتن. با کلیدها حرکت کنید؛ Escape منو را باز می‌کند.',
    testNote: 'صحنهٔ سادهٔ آزمایشی، نه مدل واقعی',
  },
};

const DIGITS = '۰۱۲۳۴۵۶۷۸۹';
export const digits = (s, lang) => (lang === 'fa' ? String(s).replace(/\d/g, (d) => DIGITS[d]) : String(s));

export function say(lang, key, fill = {}) {
  return TEXT[lang][key].replace(/\{(\w+)\}/g, (_, k) => digits(fill[k] ?? '', lang));
}

/** The number key of each lift stop: the floor's own number, 0 for the ground, the next free one for the roof; a basement has no
 *  key of its own on a keyboard's number row, so -1, -2 take 9, 8. Listed in the order of the stops. */
export function liftKeys(stops, levels) {
  const code = stops.map((s) => floorCode(s, levels)), up = code.map(Number).filter((n) => n > 0), roof = Math.max(0, ...up) + 1;
  return code.map((c) => (c === 'G' ? 0 : c === 'R' ? roof : c.startsWith('\u2212') ? 10 - Number(c.slice(1)) : Number(c)));
}

/** A floor's sign in the lift and on the map: -2, -1, G, 1, 2 ..., R for the roof. */
export function floorCode(level, levels) {
  const id = level.level || level.id;
  if (/roof/i.test(id)) return 'R';
  const s = [...levels].sort((a, b) => a.elev - b.elev), g = s.reduce((b, l, i) => (Math.abs(l.elev) < Math.abs(s[b].elev) ? i : b), 0), n = s.findIndex((l) => l.id === id) - g;
  return n === 0 ? 'G' : String(n).replace('-', '\u2212');
}

/** "First floor: a one-level home, step-free" -> "First floor". */
export function floorLabel(level, lang) { if (/roof/i.test(level.level || level.id)) return lang === 'fa' ? 'بام' : 'Roof'; return String(level[lang === 'fa' ? 'name_fa' : 'name_en'] || level.id).split(/[:،,]/)[0].trim(); }
