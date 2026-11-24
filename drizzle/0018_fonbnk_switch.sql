-- S14: the Fonbnk route (Kenya and Ghana airtime) starts switched off. An operator turns it on in /ops once Fonbnk
-- has enabled order creation for Todoku's account.
INSERT INTO "kill_switches" ("key", "enabled", "reason", "automatic")
VALUES ('provider:fonbnk', true, 'Off until Fonbnk enables order creation', false)
ON CONFLICT ("key") DO NOTHING;
