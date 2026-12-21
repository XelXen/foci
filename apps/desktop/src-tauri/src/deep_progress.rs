// The Deep, part two: streaks and shields, quests, the decor shop and the view
// the panel renders (ADR 0008). Hatching itself lives in deep.rs.
use crate::deep::*;
use crate::model_deep::*;
use crate::runtime::Runtime;
use chrono::{Local, NaiveDate, TimeZone, Timelike};
use foci_core::reef;
use foci_core::reef::quests::{self, DayFacts, LifeFacts};
use foci_store::CreatureRow;

impl Runtime {
    /// Award a shield at every `shield_every` streak days; spend one to bridge a single missed day.
    pub fn maintain_streak(&self) {
        let c = cfg();
        let today = self.today();
        let Ok(t) = NaiveDate::parse_from_str(&today, "%Y-%m-%d") else {
            return;
        };
        let had: u32 = self.kv(SHIELDS);
        let mut shields = had;
        let yesterday = (t - chrono::Days::new(1)).format("%Y-%m-%d").to_string();
        let before = (t - chrono::Days::new(2)).format("%Y-%m-%d").to_string();
        let met = |d: &str| {
            self.store
                .days(d, d)
                .unwrap_or_default()
                .iter()
                .any(|r| r.focused_ms as f64 >= r.target_minutes as f64 * 60_000.0 * 0.5)
        };
        let mut shielded: Vec<String> = self.kv(SHIELDED);
        if shields > 0
            && !met(&yesterday)
            && !shielded.contains(&yesterday)
            && (met(&before) || shielded.contains(&before))
        {
            shields -= 1;
            shielded.push(yesterday);
            self.put(SHIELDED, &shielded);
        }
        let streak = self.streak();
        let paid: String = self.kv(SHIELD_PAID);
        if streak > 0 && streak.is_multiple_of(c.shield_every) && paid != today {
            shields = (shields + 1).min(c.max_shields);
            self.put(SHIELD_PAID, &today);
        }
        if shields != had {
            self.put(SHIELDS, &shields);
        }
        if streak > self.kv::<u32>(BEST_STREAK) {
            self.put(BEST_STREAK, &streak);
        }
    }

    pub fn best_streak(&self) -> u32 {
        self.kv::<u32>(BEST_STREAK).max(self.streak())
    }

    pub fn day_facts(&self) -> DayFacts {
        let day = self.today();
        let n = |k: &str| self.store.counter(&day, k).unwrap_or(0).max(0) as u32;
        let minute_of = |unix: i64| {
            Local
                .timestamp_millis_opt(unix)
                .single()
                .map(|t| t.hour() * 60 + t.minute())
        };
        let mut starts: Vec<u32> = self
            .store
            .sessions_on(&day)
            .unwrap_or_default()
            .iter()
            .filter_map(|s| minute_of(s.started_at))
            .collect();
        if let Some(s) = self.tracker.session() {
            // A session from before midnight starts today's part at midnight.
            let from = self
                .day_part
                .as_ref()
                .map_or(self.unix_of(s.started_at), |p| p.from);
            starts.extend(minute_of(from));
        }
        let st = self.state();
        DayFacts {
            focused_min: st.today.focused_ms / 60_000.0,
            blocks: n("blocks"),
            clean_blocks: n("clean"),
            first_start_min: starts.into_iter().min(),
            tasks_done: n("tasks"),
            thoughts_parked: n("thoughts"),
            breaks: n("breaks"),
            goal_met: st.today.focused_ms >= f64::from(st.today.target_minutes) * 60_000.0,
            longest_block_min: n("longest") as f64,
        }
    }

    fn claimed_key(&self) -> String {
        format!("deep.claimed.{}", self.today())
    }

    pub fn claim_quest(&mut self, slot: u32) -> Result<(), String> {
        let level = reef::level_of(self.store.balance(XP).unwrap_or(0)).0;
        let qs = quests::daily(&self.today(), level, &self.day_facts());
        let q = qs.iter().find(|q| q.slot == slot).ok_or("no such quest")?;
        let mut claimed: Vec<u32> = self.kv(&self.claimed_key());
        if claimed.contains(&slot) {
            return Err("already claimed".into());
        }
        if !q.done() {
            return Err("not done yet".into());
        }
        let _ = self.store.add_balance(PEARL, i64::from(q.pearls));
        let _ = self.store.add_balance(XP, i64::from(q.xp));
        claimed.push(slot);
        if claimed.len() == qs.len() {
            let g: u32 = self.kv(GOLDEN);
            self.put(GOLDEN, &(g + 1));
        }
        self.put(&self.claimed_key(), &claimed);
        Ok(())
    }

    pub fn buy_decor(&mut self, id: &str) -> Result<(), String> {
        if self.phase() == foci_core::Phase::Focus {
            return Err("The shop opens outside focus.".into());
        }
        let d = cfg()
            .decor
            .iter()
            .find(|d| d.id == id)
            .ok_or("unknown decoration")?;
        if self
            .store
            .inventory()
            .unwrap_or_default()
            .iter()
            .any(|(i, _)| i == id)
        {
            return Err("already yours".into());
        }
        if self.store.balance(PEARL).unwrap_or(0) < i64::from(d.price) {
            return Err("not enough pearls".into());
        }
        let _ = self.store.add_balance(PEARL, -i64::from(d.price));
        self.store
            .own(id, self.unix_now())
            .map_err(|e| e.to_string())?;
        let _ = self.store.equip(id, true);
        Ok(())
    }

    pub fn place_decor(&mut self, id: &str, on: bool) -> Result<(), String> {
        if !self
            .store
            .inventory()
            .unwrap_or_default()
            .iter()
            .any(|(i, _)| i == id)
        {
            return Err("not yours yet".into());
        }
        self.store.equip(id, on).map_err(|e| e.to_string())
    }

    pub fn deep_view(&self) -> DeepView {
        self.ensure_deep();
        self.ensure_families();
        self.maintain_streak();
        let c = cfg();
        let hours = self.lifetime_hours();
        let xp = self.store.balance(XP).unwrap_or(0);
        let (level, into, need) = reef::level_of(xp);
        let all = self.store.creatures().unwrap_or_default();
        let zone_of = |id: &str| c.zones.iter().position(|z| z.id == id).unwrap_or(0) as u32;
        let inv = self.store.inventory().unwrap_or_default();
        let best_streak = self.best_streak();
        let founders: Vec<&CreatureRow> = all.iter().filter(|x| x.founder).collect();
        let mut kinds: Vec<&str> = all.iter().map(|x| x.species.as_str()).collect();
        kinds.sort_unstable();
        kinds.dedup();
        let life = LifeFacts {
            hours,
            hatches: founders.len() as u32,
            species: kinds.len() as u32,
            legendaries: founders.iter().filter(|x| x.rarity == "legendary").count() as u32,
            best_streak,
            longest_block_min: self.store.counter_max("longest").unwrap_or(0) as f64,
            tasks_done: self.store.tasks_done_count().unwrap_or(0),
            early_starts: self.store.counter_total("early").unwrap_or(0).max(0) as u32,
            late_sessions: self.store.counter_total("late").unwrap_or(0).max(0) as u32,
        };
        DeepView {
            zone: c.zone_index(hours) as u32,
            zones: c
                .zones
                .iter()
                .map(|z| ZoneView {
                    id: z.id.clone(),
                    name: z.name.clone(),
                    hours: z.hours,
                    depth: z.depth,
                })
                .collect(),
            depth_m: c.depth_m(hours),
            hours,
            level,
            xp_into: into as f64,
            xp_need: need as f64,
            pearls: self.store.balance(PEARL).unwrap_or(0) as f64,
            streak: self.streak(),
            best_streak,
            shields: self.kv(SHIELDS),
            golden_eggs: self.kv(GOLDEN),
            since_rare: self.kv(SINCE_RARE),
            pity: c.pity,
            tank: all
                .iter()
                .filter(|x| x.departed_at.is_none())
                .take(TANK_CAP + 6)
                .map(creature_view)
                .collect(),
            species: c
                .species
                .iter()
                .map(|s| SpeciesView {
                    id: s.id.clone(),
                    name: s.name.clone(),
                    zone: zone_of(&s.zone),
                    rarity: s.rarity,
                    kind: s.kind.clone(),
                    colors: s.colors.clone(),
                    glow: s.glow,
                    blurb: s.blurb.clone(),
                    found: all.iter().filter(|x| x.species == s.id).count() as u32,
                })
                .collect(),
            quests: quests::daily(&self.today(), level, &self.day_facts()),
            claimed: self.kv(&self.claimed_key()),
            achievements: quests::achievements(&life),
            decor: c
                .decor
                .iter()
                .map(|d| {
                    let owned = inv.iter().find(|(i, _)| *i == d.id);
                    DecorView {
                        id: d.id.clone(),
                        name: d.name.clone(),
                        price: d.price,
                        owned: owned.is_some(),
                        placed: owned.is_some_and(|(_, on)| *on),
                    }
                })
                .collect(),
            generations: all.iter().map(|x| x.generation).max().unwrap_or(0),
            departed: all.iter().filter(|x| x.departed_at.is_some()).count() as u32,
            shop_open: self.phase() != foci_core::Phase::Focus,
            unseen: self.kv(UNSEEN),
            families: self.families_view(&all),
            tide: self.tide(),
            chronicle: self.chronicle_recent(),
        }
    }

    /// Counters for quests and achievements when a session starts.
    pub fn note_session_start(&self) {
        let day = self.today();
        let hour = Local
            .timestamp_millis_opt(self.unix_now())
            .single()
            .map_or(12, |t| t.hour());
        if hour < 8 {
            let _ = self.store.bump(&day, "early", 1);
        }
        if hour >= 22 {
            let _ = self.store.bump(&day, "late", 1);
        }
    }
}
