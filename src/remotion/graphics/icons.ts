import {
  Banknote, Bike, BookOpen, Building2, Bus, Coffee, Fuel, Handshake, Headphones, Landmark, Languages, Leaf, PiggyBank, Plane, Receipt, Shirt, Store, TrainFront, Truck, Utensils, Wallet,
  Award, Bell, Brain, Bug, CalendarDays, Camera, ChartNoAxesCombined, Check, CircleAlert, Clock, Cloud, Code, Cookie, Cpu, CreditCard, Crown, Database, DollarSign, Eye, Flame,
  Gift, Globe, GraduationCap, Hammer, Heart, House, Info, Key, Laptop, Lightbulb, Link, Lock, Mail, MapPin, Megaphone, MessageCircle, Mic, Moon, Music, Package,
  Phone, Play, Rocket, Search, Settings, Shield, ShoppingCart, Smile, Sparkles, Star, Sun, Target, ThumbsDown, ThumbsUp, Timer, TrendingDown, TrendingUp, TriangleAlert, Trophy, User,
  Users, Video, Wand, Wifi, X, Zap, type LucideIcon,
} from "lucide-react";

/** Icons a graphic can use, by the name stored in the project. */
export const ICONS = {
  star: Star, heart: Heart, flame: Flame, zap: Zap, rocket: Rocket, sparkles: Sparkles, crown: Crown, trophy: Trophy, award: Award, target: Target,
  lightbulb: Lightbulb, brain: Brain, check: Check, x: X, alert: CircleAlert, warning: TriangleAlert, info: Info, eye: Eye, search: Search, lock: Lock,
  key: Key, shield: Shield, cookie: Cookie, code: Code, bug: Bug, cpu: Cpu, database: Database, cloud: Cloud, globe: Globe, wifi: Wifi,
  link: Link, laptop: Laptop, phone: Phone, camera: Camera, video: Video, mic: Mic, music: Music, play: Play, megaphone: Megaphone, bell: Bell,
  message: MessageCircle, mail: Mail, user: User, users: Users, smile: Smile, thumbsUp: ThumbsUp, thumbsDown: ThumbsDown, trendingUp: TrendingUp, trendingDown: TrendingDown, chart: ChartNoAxesCombined,
  dollar: DollarSign, card: CreditCard, cart: ShoppingCart, package: Package, gift: Gift, clock: Clock, timer: Timer, calendar: CalendarDays, mapPin: MapPin, home: House,
  settings: Settings, hammer: Hammer, wand: Wand, graduation: GraduationCap, sun: Sun, moon: Moon,
  store: Store, building: Building2, bank: Landmark, banknote: Banknote, wallet: Wallet, receipt: Receipt, savings: PiggyBank, handshake: Handshake, truck: Truck, bike: Bike,
  train: TrainFront, bus: Bus, plane: Plane, fuel: Fuel, languages: Languages, book: BookOpen, headphones: Headphones, food: Utensils, coffee: Coffee, clothes: Shirt, leaf: Leaf,
} satisfies Record<string, LucideIcon>;
export type IconName = keyof typeof ICONS;
export const iconFor = (name: string): LucideIcon => ICONS[name as IconName] ?? Star;
