import {
  Wallet,
  ShoppingBasket,
  Utensils,
  Coffee,
  UtensilsCrossed,
  Package,
  HeartPulse,
  Fuel,
  Car,
  Zap,
  Droplets,
  Home,
  Smartphone,
  Wifi,
  Plane,
  Cpu,
  Briefcase,
  MoreHorizontal,
  PiggyBank,
  ShieldCheck,
  Gift,
  ShoppingBag,
  GraduationCap,
  Dumbbell,
  Music,
  PawPrint,
  CreditCard,
  Tag,
  ArrowLeftRight,
  type LucideIcon,
} from "lucide-react";

export const CATEGORY_ICON_MAP: Record<string, LucideIcon> = {
  Wallet,
  ShoppingBasket,
  Utensils,
  Coffee,
  UtensilsCrossed,
  Package,
  HeartPulse,
  Fuel,
  Car,
  Zap,
  Droplets,
  Home,
  Smartphone,
  Wifi,
  Plane,
  Cpu,
  Briefcase,
  MoreHorizontal,
  PiggyBank,
  ShieldCheck,
  Gift,
  ShoppingBag,
  GraduationCap,
  Dumbbell,
  Music,
  PawPrint,
  CreditCard,
  Tag,
  ArrowLeftRight,
};

export const CATEGORY_ICON_NAMES = Object.keys(CATEGORY_ICON_MAP);

export function CategoryIcon({
  name,
  className = "h-4 w-4",
}: {
  name?: string | null;
  className?: string;
}) {
  const Icon = (name && CATEGORY_ICON_MAP[name]) || Tag;
  return <Icon className={className} />;
}
