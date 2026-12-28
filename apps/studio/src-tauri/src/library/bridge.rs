use super::*;
use base64::prelude::*;
use serde_json::{json, Value};

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase", deny_unknown_fields)]
pub enum Action {
    Describe,
    Choose,
    Guard {
        sequence: u64,
        dirty: bool,
        busy: bool,
    },
    Configure {
        exports: String,
        archive: String,
    },
    List {
        area: Area,
    },
    Read {
        area: Area,
        name: String,
    },
    Stage {
        area: Area,
        name: String,
        payload: String,
        baseline: Option<String>,
    },
    Commit {
        ticket: String,
    },
}

impl Library {
    fn description(&self) -> Value {
        json!({ "id": self.id, "root": self.root.display().to_string(), "settings": self.settings })
    }
}

impl Action {
    pub fn run(
        self,
        active: &mut Option<Library>,
        root: &Path,
        session: &str,
    ) -> io::Result<Value> {
        if matches!(self, Self::Choose) {
            if let Some(dir) = rfd::FileDialog::new()
                .set_title("选择独立的订单工作区")
                .pick_folder()
            {
                *active = Some(Library::open(&dir)?);
            } else {
                return Ok(Value::Null);
            }
        } else if active.is_none() {
            *active = Some(Library::open(root)?);
        }
        let lib = active.as_mut().unwrap();
        if matches!(self, Self::Describe | Self::Choose) {
            return Ok(lib.description());
        }
        if lib.id != session {
            return Err(io::Error::other("工作区已更换，请重新打开"));
        }
        Ok(match self {
            Self::Guard {
                sequence,
                dirty,
                busy,
            } => {
                if sequence > lib.guard.sequence {
                    lib.guard = Guard {
                        sequence,
                        dirty,
                        busy,
                    };
                }
                Value::Null
            }
            Self::Configure { exports, archive } => {
                lib.configure(exports, archive)?;
                lib.description()
            }
            Self::List { area } => json!(lib.list(area)?),
            Self::Read { area, name } => {
                Value::String(BASE64_STANDARD.encode(lib.read(area, &name)?))
            }
            Self::Stage {
                area,
                name,
                payload,
                baseline,
            } => {
                if payload.len() > LIMIT.div_ceil(3) * 4 {
                    return Err(io::Error::other("工程体积超限"));
                }
                let data = BASE64_STANDARD
                    .decode(payload)
                    .map_err(|_| io::Error::other("工程数据损坏"))?;
                let (ticket, bytes) = lib.stage(area, &name, &data, baseline)?;
                json!({ "ticket": ticket, "payload": BASE64_STANDARD.encode(bytes) })
            }
            Self::Commit { ticket } => Value::String(BASE64_STANDARD.encode(lib.commit(&ticket)?)),
            Self::Describe | Self::Choose => unreachable!(),
        })
    }
}

#[test]
fn a_request_from_another_workspace_cannot_read_or_commit() {
    let dir = tempfile::tempdir().unwrap();
    let lib = Library::open(dir.path()).unwrap();
    let mut next = Some(Library::open(dir.path()).unwrap());
    let action = Action::List { area: Area::Orders };
    assert!(action.run(&mut next, dir.path(), &lib.id).is_err());
    let bad = json!({"kind": "list", "area": "orders", "path": "../"});
    assert!(serde_json::from_value::<Action>(bad).is_err());
}

#[test]
fn the_latest_editor_guard_survives_an_out_of_order_saved_notification() {
    let dir = tempfile::tempdir().unwrap();
    let mut lib = Some(Library::open(dir.path()).unwrap());
    let id = lib.as_ref().unwrap().id.clone();
    for (sequence, dirty) in [(2, true), (1, false)] {
        let action: Action = serde_json::from_value(json!({
            "kind": "guard", "sequence": sequence, "dirty": dirty, "busy": false
        }))
        .unwrap();
        action.run(&mut lib, dir.path(), &id).unwrap();
    }
    assert!(lib.unwrap().guard.dirty);
}
