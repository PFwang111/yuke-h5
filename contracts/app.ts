export const LEVELS = ["零基础", "入门", "进阶", "高阶"] as const;
export type Level = (typeof LEVELS)[number];

export const HANDEDNESS = ["右手持拍", "左手持拍", "暂未确定"] as const;
export type Handedness = (typeof HANDEDNESS)[number];

export const CLASS_TYPES = ["1v1", "1v2", "小班"] as const;
export type ClassType = (typeof CLASS_TYPES)[number];

export type Venue = {
  id: string;
  name: string;
  shortName: string;
  address: string;
};

export type WeeklyTemplate = {
  id: string;
  weekday: number; // 1=周一 ... 7=周日
  startTime: string;
  endTime: string;
  venueId: string;
  classType: ClassType;
  capacity: number;
  includesVenueFee: boolean;
  enabled: boolean;
  plan?: string;
};

export type PublicSettings = {
  coachCode: string;
  coachName: string;
  wechatId: string;
  cancelHours: number;
  venues: Venue[];
  templates: WeeklyTemplate[];
  techTags: string[];
  defaultDuration: number;
};

export type CoachListItem = {
  code: string;
  name: string;
  studentCount: number;
};

export type StudentProfile = {
  id: number;
  name: string;
  phoneLast4: string;
  level: string;
  handedness: string;
  goal: string;
  passcode: string;
  credits: number;
  isDemo: boolean;
  createdAt: Date;
};

export type BookingBrief = {
  id: number;
  studentId: number;
  studentName?: string;
  note: string;
  status: "booked" | "cancelled" | "completed";
  creditDeducted: boolean;
  completedAt: Date | null;
  createdAt: Date;
};

export type SlotView = {
  id: number;
  date: string;
  startTime: string;
  endTime: string;
  venueId: string;
  venueName: string;
  venueShortName: string;
  venueAddress: string;
  classType: string;
  capacity: number;
  includesVenueFee: boolean;
  plan: string;
  status: string;
  isDemo: boolean;
  bookedCount: number;
  remainingCount: number;
  isFull: boolean;
  myBooking?: BookingBrief | null;
  bookings?: BookingBrief[];
};

export type LedgerItem = {
  id: number;
  type: string;
  delta: number;
  balanceAfter: number;
  note: string;
  bookingId: number | null;
  createdAt: Date;
};

export type SummaryBrief = {
  id: number;
  bookingId: number;
  slotId: number;
  studentId: number;
  studentName: string;
  date: string;
  startTime: string;
  endTime: string;
  venueName: string;
  tags: string[];
  comment: string;
  nextFocus: string;
  photoCount: number;
  isDemo: boolean;
  createdAt: Date;
};

export type StudentBootstrap = {
  role: "student";
  student: StudentProfile;
  settings: PublicSettings;
  slots: SlotView[];
  bookings: Array<BookingBrief & { slot: SlotView }>;
  ledger: LedgerItem[];
  summaries: SummaryBrief[];
};

export type CoachBootstrap = {
  role: "coach";
  settings: PublicSettings;
  slots: SlotView[];
  students: Array<StudentProfile & { lastLessonAt: string | null; activeFutureCount: number }>;
  summaries: SummaryBrief[];
  demoCounts: { students: number; slots: number };
  serverNow: string;
};

export const DEFAULT_TECH_TAGS = [
  "高远球",
  "挑球",
  "网前搓放",
  "平抽挡",
  "杀球",
  "发球接发",
  "米字步法",
  "启动步",
  "双打轮转",
  "反手过渡",
];
