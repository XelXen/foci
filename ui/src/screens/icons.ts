// Icon names used by the core (quests, achievements) mapped to lucide icons.
import { Anchor, BookOpen, Check, Coffee, Crown, Droplet, Egg, Flame, Inbox, Layers, Microscope, Moon, Mountain, Sparkles, Sunrise, Target, Timer, Waves, type LucideIcon } from 'lucide-react';

const MAP: Record<string, LucideIcon> = { anchor: Anchor, book: BookOpen, check: Check, coffee: Coffee, crown: Crown, droplet: Droplet, egg: Egg, flame: Flame, inbox: Inbox, layers: Layers, microscope: Microscope, moon: Moon, mountain: Mountain, sparkles: Sparkles, sunrise: Sunrise, target: Target, timer: Timer, waves: Waves };

export const iconFor = (name: string): LucideIcon => MAP[name] ?? Sparkles;
