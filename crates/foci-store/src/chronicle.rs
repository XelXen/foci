//! The living Deep (migration 5, ADR 0009): what happened in the tank, block by
//! block, and how big each family was after it.

use crate::{Result, Store};
use rusqlite::params;

#[derive(Debug, Clone, PartialEq)]
pub struct ChronicleRow {
    pub id: i64,
    pub at: i64,
    /// Which block (a running count of hatches) this happened in.
    pub block: i64,
    pub kind: String,
    pub text: String,
    pub family: Option<i64>,
    pub creature: Option<i64>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct CensusRow {
    pub block: i64,
    pub family: i64,
    pub n: u32,
}

impl Store {
    pub fn add_chronicle(&self, rows: &[ChronicleRow]) -> Result<()> {
        for r in rows {
            self.conn.execute(
                "INSERT INTO chronicle(at, block, kind, text, family, creature) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                params![r.at, r.block, r.kind, r.text, r.family, r.creature],
            )?;
        }
        Ok(())
    }

    /// The latest entries, newest block first, in the order they were told.
    pub fn chronicle(&self, limit: u32) -> Result<Vec<ChronicleRow>> {
        let mut st = self.conn.prepare(
            "SELECT id, at, block, kind, text, family, creature FROM chronicle ORDER BY block DESC, id ASC LIMIT ?1",
        )?;
        let rows = st.query_map([limit], |r| {
            Ok(ChronicleRow {
                id: r.get(0)?,
                at: r.get(1)?,
                block: r.get(2)?,
                kind: r.get(3)?,
                text: r.get(4)?,
                family: r.get(5)?,
                creature: r.get(6)?,
            })
        })?;
        Ok(rows.collect::<std::result::Result<_, _>>()?)
    }

    pub fn add_census(&self, block: i64, at: i64, sizes: &[(i64, u32)]) -> Result<()> {
        for (family, n) in sizes {
            self.conn.execute(
                "INSERT OR REPLACE INTO census(block, at, family, n) VALUES (?1, ?2, ?3, ?4)",
                params![block, at, family, n],
            )?;
        }
        Ok(())
    }

    /// Family sizes over the last `blocks` blocks, oldest first.
    pub fn census(&self, blocks: u32) -> Result<Vec<CensusRow>> {
        let mut st = self.conn.prepare(
            "SELECT block, family, n FROM census WHERE block > (SELECT COALESCE(MAX(block), 0) FROM census) - ?1 ORDER BY block, family",
        )?;
        let rows = st.query_map([blocks], |r| {
            Ok(CensusRow {
                block: r.get(0)?,
                family: r.get(1)?,
                n: r.get(2)?,
            })
        })?;
        Ok(rows.collect::<std::result::Result<_, _>>()?)
    }

    /// A creature leaves the tank, for a reason. Founders too (they retire).
    pub fn end_creature(&self, id: i64, at: i64, fate: &str) -> Result<()> {
        self.conn.execute(
            "UPDATE creatures SET departed_at = ?2, fate = ?3 WHERE id = ?1 AND departed_at IS NULL",
            params![id, at, fate],
        )?;
        Ok(())
    }

    pub fn set_creature_family(&self, id: i64, family: i64) -> Result<()> {
        self.conn.execute(
            "UPDATE creatures SET family = ?2 WHERE id = ?1",
            params![id, family],
        )?;
        Ok(())
    }

    pub fn name_creature(&self, id: i64, name: &str) -> Result<()> {
        self.conn.execute(
            "UPDATE creatures SET name = ?2 WHERE id = ?1",
            params![id, name],
        )?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn chronicle_and_census_round_trip() {
        let s = Store::in_memory().expect("store");
        let row = |block, text: &str| ChronicleRow {
            id: 0,
            at: 1,
            block,
            kind: "births".into(),
            text: text.into(),
            family: Some(1),
            creature: None,
        };
        s.add_chronicle(&[row(1, "a"), row(2, "b"), row(2, "c")])
            .expect("add");
        let c = s.chronicle(10).expect("read");
        assert_eq!(
            c.iter().map(|r| r.text.as_str()).collect::<Vec<_>>(),
            ["b", "c", "a"]
        );
        s.add_census(1, 1, &[(1, 3), (2, 1)]).expect("census");
        s.add_census(2, 2, &[(1, 5)]).expect("census");
        s.add_census(3, 3, &[(1, 6)]).expect("census");
        let last2 = s.census(2).expect("read");
        assert_eq!(
            last2.iter().map(|r| (r.block, r.n)).collect::<Vec<_>>(),
            [(2, 5), (3, 6)]
        );
    }
}
