export type ScriptKey =
  | 'latin'
  | 'greek'
  | 'devanagari'
  | 'bengali'
  | 'jp'
  | 'kr'
  | 'sc'
  | 'tc'
  | 'arabic'
  | 'thai'
  | 'hebrew'
  | 'tamil'
  | 'telugu'
  | 'gujarati'
  | 'kannada'
  | 'malayalam'
  | 'gurmukhi'
  | 'oriya'
  | 'urdu'
  | 'sinhala'
  | 'khmer'
  | 'armenian'
  | 'georgian'
  | 'ethiopic'
  | 'lao'
  | 'myanmar';

export interface LanguagePhrase {
  lang: string;
  text: string;
  font: ScriptKey;
  rtl?: boolean;
}

export const languages: LanguagePhrase[] = [
  { lang: 'English', text: 'I Love You', font: 'latin' },
  { lang: 'Hindi', text: 'मैं तुमसे प्यार करता हूँ', font: 'devanagari' },
  { lang: 'Bengali', text: 'আমি তোমাকে ভালোবাসি', font: 'bengali' },
  { lang: 'French', text: "Je t'aime", font: 'latin' },
  { lang: 'Spanish', text: 'Te amo', font: 'latin' },
  { lang: 'Portuguese', text: 'Eu te amo', font: 'latin' },
  { lang: 'Italian', text: 'Ti amo', font: 'latin' },
  { lang: 'German', text: 'Ich liebe dich', font: 'latin' },
  { lang: 'Japanese', text: '愛してる', font: 'jp' },
  { lang: 'Korean', text: '사랑해', font: 'kr' },
  { lang: 'Chinese (Simplified)', text: '我爱你', font: 'sc' },
  { lang: 'Arabic', text: 'أحبك', font: 'arabic', rtl: true },
  { lang: 'Russian', text: 'Я тебя люблю', font: 'latin' },
  { lang: 'Turkish', text: 'Seni seviyorum', font: 'latin' },
  { lang: 'Thai', text: 'ฉันรักคุณ', font: 'thai' },
  { lang: 'Greek', text: "Σ' αγαπώ", font: 'greek' },
  { lang: 'Dutch', text: 'Ik hou van jou', font: 'latin' },
  { lang: 'Indonesian', text: 'Aku cinta kamu', font: 'latin' },
  { lang: 'Chinese (Traditional)', text: '我愛你', font: 'tc' },
  { lang: 'Marathi', text: 'मी तुझ्यावर प्रेम करतो', font: 'devanagari' },
  { lang: 'Nepali', text: 'म तिमीलाई माया गर्छु', font: 'devanagari' },
  { lang: 'Tamil', text: 'நான் உன்னை காதலிக்கிறேன்', font: 'tamil' },
  { lang: 'Telugu', text: 'నేను నిన్ను ప్రేమిస్తున్నాను', font: 'telugu' },
  { lang: 'Gujarati', text: 'હું તને પ્રેમ કરું છું', font: 'gujarati' },
  { lang: 'Kannada', text: 'ನಾನು ನಿನ್ನನ್ನು ಪ್ರೀತಿಸುತ್ತೇನೆ', font: 'kannada' },
  { lang: 'Malayalam', text: 'ഞാൻ നിന്നെ സ്നേഹിക്കുന്നു', font: 'malayalam' },
  { lang: 'Punjabi', text: 'ਮੈਂ ਤੈਨੂੰ ਪਿਆਰ ਕਰਦਾ ਹਾਂ', font: 'gurmukhi' },
  { lang: 'Odia', text: 'ମୁଁ ତୁମକୁ ଭଲ ପାଏ', font: 'oriya' },
  { lang: 'Urdu', text: 'میں تم سے محبت کرتا ہوں', font: 'urdu', rtl: true },
  { lang: 'Persian', text: 'دوستت دارم', font: 'arabic', rtl: true },
  { lang: 'Hebrew', text: 'אני אוהב אותך', font: 'hebrew', rtl: true },
  { lang: 'Sinhala', text: 'මම ඔයාට ආදරෙයි', font: 'sinhala' },
  { lang: 'Khmer', text: 'ខ្ញុំស្រលាញ់អ្នក', font: 'khmer' },
  { lang: 'Armenian', text: 'Ես քեզ սիրում եմ', font: 'armenian' },
  { lang: 'Georgian', text: 'მიყვარხარ', font: 'georgian' },
  { lang: 'Amharic', text: 'እወድሃለሁ', font: 'ethiopic' },
  { lang: 'Ukrainian', text: 'Я тебе кохаю', font: 'latin' },
  { lang: 'Kazakh', text: 'Мен сені сүйемін', font: 'latin' },
  { lang: 'Mongolian', text: 'Би чамд хайртай', font: 'latin' },
  { lang: 'Vietnamese', text: 'Anh yêu em', font: 'latin' },
  { lang: 'Filipino', text: 'Mahal kita', font: 'latin' },
  { lang: 'Malay', text: 'Saya cintakan awak', font: 'latin' },
  { lang: 'Swahili', text: 'Nakupenda', font: 'latin' },
  { lang: 'Zulu', text: 'Ngiyakuthanda', font: 'latin' },
  { lang: 'Polish', text: 'Kocham cię', font: 'latin' },
  { lang: 'Czech', text: 'Miluji tě', font: 'latin' },
  { lang: 'Hungarian', text: 'Szeretlek', font: 'latin' },
  { lang: 'Romanian', text: 'Te iubesc', font: 'latin' },
  { lang: 'Swedish', text: 'Jag älskar dig', font: 'latin' },
  { lang: 'Norwegian', text: 'Jeg elsker deg', font: 'latin' },
  { lang: 'Danish', text: 'Jeg elsker dig', font: 'latin' },
  { lang: 'Finnish', text: 'Minä rakastan sinua', font: 'latin' },
  { lang: 'Icelandic', text: 'Ég elska þig', font: 'latin' },
  { lang: 'Irish', text: 'Tá grá agam duit', font: 'latin' },
  { lang: 'Welsh', text: "Rwy'n dy garu di", font: 'latin' },
  { lang: 'Catalan', text: "T'estimo", font: 'latin' },
  { lang: 'Hawaiian', text: 'Aloha au iā ʻoe', font: 'latin' },
  { lang: 'Māori', text: 'Kei te aroha au ki a koe', font: 'latin' },
  { lang: 'Esperanto', text: 'Mi amas vin', font: 'latin' },
  { lang: 'Sanskrit', text: 'अहं त्वयि स्निह्यामि', font: 'devanagari' },
  { lang: 'Assamese', text: 'মই তোমাক ভাল পাওঁ', font: 'bengali' },
  { lang: 'Korean (formal)', text: '사랑합니다', font: 'kr' },
  { lang: 'Lao', text: 'ຂ້ອຍຮັກເຈົ້າ', font: 'lao' },
  { lang: 'Burmese', text: 'ချစ်တယ်', font: 'myanmar' },
  { lang: 'Pashto', text: 'زه تا سره مینه لرم', font: 'arabic', rtl: true },
  { lang: 'Yiddish', text: 'איך האָב דיך ליב', font: 'hebrew', rtl: true },
  { lang: 'Afrikaans', text: 'Ek het jou lief', font: 'latin' },
  { lang: 'Albanian', text: 'Të dua', font: 'latin' },
  { lang: 'Basque', text: 'Maite zaitut', font: 'latin' },
  { lang: 'Belarusian', text: 'Я цябе кахаю', font: 'latin' },
  { lang: 'Bulgarian', text: 'Обичам те', font: 'latin' },
  { lang: 'Croatian', text: 'Volim te', font: 'latin' },
  { lang: 'Serbian', text: 'Волим те', font: 'latin' },
  { lang: 'Macedonian', text: 'Те сакам', font: 'latin' },
  { lang: 'Slovak', text: 'Ľúbim ťa', font: 'latin' },
  { lang: 'Slovenian', text: 'Ljubim te', font: 'latin' },
  { lang: 'Estonian', text: 'Ma armastan sind', font: 'latin' },
  { lang: 'Latvian', text: 'Es tevi mīlu', font: 'latin' },
  { lang: 'Lithuanian', text: 'Aš tave myliu', font: 'latin' },
  { lang: 'Galician', text: 'Quérote', font: 'latin' },
  { lang: 'Luxembourgish', text: 'Ech hunn dech gär', font: 'latin' },
  { lang: 'Maltese', text: 'Inħobbok', font: 'latin' },
  { lang: 'Scottish Gaelic', text: 'Tha gaol agam ort', font: 'latin' },
  { lang: 'Faroese', text: 'Eg elski teg', font: 'latin' },
  { lang: 'Breton', text: 'Da garout a ran', font: 'latin' },
  { lang: 'Occitan', text: "T'aimi", font: 'latin' },
  { lang: 'Corsican', text: 'Ti tengu caru', font: 'latin' },
  { lang: 'West Frisian', text: 'Ik hâld fan dy', font: 'latin' },
  { lang: 'Yoruba', text: 'Mo nifẹ rẹ', font: 'latin' },
  { lang: 'Igbo', text: "A hụrụ m gị n'anya", font: 'latin' },
  { lang: 'Hausa', text: 'Ina son ka', font: 'latin' },
  { lang: 'Somali', text: 'Waan ku jeclahay', font: 'latin' },
  { lang: 'Xhosa', text: 'Ndiyakuthanda', font: 'latin' },
  { lang: 'Malagasy', text: 'Tiako ianao', font: 'latin' },
  { lang: 'Kinyarwanda', text: 'Ndagukunda', font: 'latin' },
  { lang: 'Tswana', text: 'Ke a go rata', font: 'latin' },
  { lang: 'Shona', text: 'Ndinokuda', font: 'latin' },
  { lang: 'Chichewa', text: 'Ndimakukonda', font: 'latin' },
  { lang: 'Lingala', text: 'Nalingi yo', font: 'latin' },
  { lang: 'Wolof', text: 'Dama la nob', font: 'latin' },
  { lang: 'Oromo', text: 'Sin jaalladha', font: 'latin' },
  { lang: 'Azerbaijani', text: 'Səni sevirəm', font: 'latin' },
  { lang: 'Uzbek', text: 'Men seni sevaman', font: 'latin' },
  { lang: 'Turkmen', text: 'Men seni söýýärin', font: 'latin' },
  { lang: 'Kyrgyz', text: 'Мен сени сүйөм', font: 'latin' },
  { lang: 'Tatar', text: 'Мин сине яратам', font: 'latin' },
  { lang: 'Tajik', text: 'Ман туро дӯст медорам', font: 'latin' },
  { lang: 'Kurdish (Kurmanji)', text: 'Ez ji te hez dikim', font: 'latin' },
  { lang: 'Javanese', text: 'Aku tresna marang kowe', font: 'latin' },
  { lang: 'Sundanese', text: 'Abdi bogoh ka anjeun', font: 'latin' },
  { lang: 'Cebuano', text: 'Gihigugma tika', font: 'latin' },
  { lang: 'Samoan', text: 'Ou te alofa ia te oe', font: 'latin' },
  { lang: 'Tongan', text: 'ʻOku ou ʻofa atu', font: 'latin' },
  { lang: 'Fijian', text: 'Au domoni iko', font: 'latin' },
  { lang: 'Haitian Creole', text: 'Mwen renmen ou', font: 'latin' },
  { lang: 'Quechua', text: 'Munakuyki', font: 'latin' },
  { lang: 'Guarani', text: 'Rohayhu', font: 'latin' },
];
