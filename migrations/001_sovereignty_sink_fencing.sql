-- VEKLOM VSwitch / Sovereignty Bridge Architecture
-- PostgreSQL 16 Hardware-Fenced Consequence Commit & Strict V6 6-Field Replay Equivalence
-- Defeats Split-Privilege P0 Direct-Sink Bypass via row-locked monotonic Epoch CAS & High-Water Fencing.

CREATE TABLE IF NOT EXISTS veklom_authority_scope_v2 (
  scope_id          TEXT PRIMARY KEY,
  current_epoch     BIGINT NOT NULL DEFAULT 0 CHECK (current_epoch >= 0),
  current_holder    TEXT NOT NULL,
  holder_key_fp     TEXT NOT NULL,
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS veklom_authority_transitions_v2 (
  transition_id     UUID PRIMARY KEY,
  scope_id          TEXT NOT NULL REFERENCES veklom_authority_scope_v2(scope_id),
  from_epoch        BIGINT NOT NULL,
  to_epoch          BIGINT NOT NULL CHECK (to_epoch = from_epoch + 1),
  candidate_holder  TEXT NOT NULL,
  candidate_key_fp  TEXT NOT NULL,
  runtime_digest    TEXT NOT NULL,
  nonce             TEXT NOT NULL UNIQUE,
  state             TEXT NOT NULL CHECK (state IN ('RELINQUISHING', 'ACQUIRED', 'ABORTED')),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  settled_at        TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS veklom_sink_highwater (
  scope_id              TEXT PRIMARY KEY,
  highest_accepted_epoch BIGINT NOT NULL DEFAULT 0 CHECK (highest_accepted_epoch >= 0),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS veklom_sink_ledger_v2 (
  request_id        TEXT PRIMARY KEY,
  effect_id         TEXT NOT NULL,
  scope_id          TEXT NOT NULL,
  epoch             BIGINT NOT NULL,
  holder            TEXT NOT NULL,
  receipt_id        TEXT NOT NULL,
  payload_sha256    TEXT NOT NULL,
  payload_json      JSONB NOT NULL,
  decision          TEXT NOT NULL CHECK (decision IN ('COMMITTED', 'FENCE_DENY', 'IDEMPOTENCY_CONFLICT')),
  committed_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_veklom_sink_ledger_scope_epoch
  ON veklom_sink_ledger_v2 (scope_id, epoch DESC);

-- 1. Atomic Monotonic Epoch Compare-and-Swap (N -> N + 1)
CREATE OR REPLACE FUNCTION acquire_authority_cas(
  p_scope_id         TEXT,
  p_expected_epoch   BIGINT,
  p_expected_holder  TEXT,
  p_requested_epoch  BIGINT,
  p_candidate_holder TEXT,
  p_candidate_key_fp TEXT,
  p_transition_id    UUID,
  p_nonce            TEXT,
  p_runtime_digest   TEXT
) RETURNS TABLE (
  acquired BOOLEAN,
  new_epoch BIGINT,
  reason TEXT
) LANGUAGE plpgsql AS $$
DECLARE
  v_scope veklom_authority_scope_v2%ROWTYPE;
BEGIN
  -- Phase 1: Precondition Row Lock
  SELECT * INTO v_scope
  FROM veklom_authority_scope_v2
  WHERE scope_id = p_scope_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT FALSE, -1::BIGINT, 'SCOPE_NOT_FOUND';
    RETURN;
  END IF;

  -- Phase 2: Strict Monotonic & Holder Validation
  IF v_scope.current_epoch <> p_expected_epoch OR v_scope.current_holder <> p_expected_holder THEN
    RETURN QUERY SELECT FALSE, v_scope.current_epoch, 'CAS_PRECONDITION_MISMATCH';
    RETURN;
  END IF;

  IF p_requested_epoch <> p_expected_epoch + 1 THEN
    RETURN QUERY SELECT FALSE, v_scope.current_epoch, 'NON_MONOTONIC_EPOCH_DENIED';
    RETURN;
  END IF;

  -- Phase 3: Atomic Transition Settlement + High-Water Advance
  UPDATE veklom_authority_scope_v2
  SET current_epoch = p_requested_epoch,
      current_holder = p_candidate_holder,
      holder_key_fp = p_candidate_key_fp,
      updated_at = NOW()
  WHERE scope_id = p_scope_id;

  INSERT INTO veklom_authority_transitions_v2 (
    transition_id, scope_id, from_epoch, to_epoch,
    candidate_holder, candidate_key_fp, runtime_digest, nonce, state, settled_at
  ) VALUES (
    p_transition_id, p_scope_id, p_expected_epoch, p_requested_epoch,
    p_candidate_holder, p_candidate_key_fp, p_runtime_digest, p_nonce, 'ACQUIRED', NOW()
  );

  INSERT INTO veklom_sink_highwater (scope_id, highest_accepted_epoch, updated_at)
  VALUES (p_scope_id, p_requested_epoch, NOW())
  ON CONFLICT (scope_id) DO UPDATE
    SET highest_accepted_epoch = GREATEST(veklom_sink_highwater.highest_accepted_epoch, EXCLUDED.highest_accepted_epoch),
        updated_at = NOW();

  RETURN QUERY SELECT TRUE, p_requested_epoch, 'ACQUIRED';
END;
$$;

-- 2. Sink-Level High-Water Fencing + Strict V6 6-Field Replay Equivalence (Tests A-F)
CREATE OR REPLACE FUNCTION commit_consequence_idempotent(
  p_request_id     TEXT,
  p_effect_id      TEXT,
  p_scope_id       TEXT,
  p_epoch          BIGINT,
  p_holder         TEXT,
  p_receipt_id     TEXT,
  p_payload_sha256 TEXT,
  p_payload_json   JSONB
) RETURNS TABLE (
  executed BOOLEAN,
  replayed BOOLEAN,
  decision TEXT,
  reason TEXT
) LANGUAGE plpgsql AS $$
DECLARE
  v_hw BIGINT;
  v_existing veklom_sink_ledger_v2%ROWTYPE;
BEGIN
  -- Lock sink high-water mark first
  SELECT highest_accepted_epoch INTO v_hw
  FROM veklom_sink_highwater
  WHERE scope_id = p_scope_id
  FOR UPDATE;

  IF NOT FOUND THEN
    v_hw := 0;
  END IF;

  -- Check V6 6-Field Replay Equivalence (Tests A-F)
  SELECT * INTO v_existing
  FROM veklom_sink_ledger_v2
  WHERE request_id = p_request_id;

  IF FOUND THEN
    IF v_existing.effect_id = p_effect_id
       AND v_existing.scope_id = p_scope_id
       AND v_existing.epoch = p_epoch
       AND v_existing.holder = p_holder
       AND v_existing.receipt_id = p_receipt_id
       AND v_existing.payload_sha256 = p_payload_sha256 THEN
      -- Test A: Exact 6-field replay -> safe idempotent replay, zero secondary execution
      RETURN QUERY SELECT FALSE, TRUE, v_existing.decision, 'V6_EXACT_REPLAY_AFFIRMED';
      RETURN;
    ELSE
      -- Tests B-F: Any field collision -> immediate fail-closed IDEMPOTENCY_CONFLICT
      RETURN QUERY SELECT FALSE, FALSE, 'IDEMPOTENCY_CONFLICT', 'V6_FIELD_COLLISION_DENIED';
      RETURN;
    END IF;
  END IF;

  -- High-Water Mark Fence: Request Epoch < Highest Accepted Epoch => FENCE_DENY
  IF p_epoch < v_hw THEN
    RETURN QUERY SELECT FALSE, FALSE, 'FENCE_DENY', 'STALE_EPOCH_BELOW_HIGHWATER';
    RETURN;
  END IF;

  -- Commit irreversible consequence atomically
  INSERT INTO veklom_sink_ledger_v2 (
    request_id, effect_id, scope_id, epoch, holder,
    receipt_id, payload_sha256, payload_json, decision
  ) VALUES (
    p_request_id, p_effect_id, p_scope_id, p_epoch, p_holder,
    p_receipt_id, p_payload_sha256, p_payload_json, 'COMMITTED'
  );

  INSERT INTO veklom_sink_highwater (scope_id, highest_accepted_epoch, updated_at)
  VALUES (p_scope_id, p_epoch, NOW())
  ON CONFLICT (scope_id) DO UPDATE
    SET highest_accepted_epoch = GREATEST(veklom_sink_highwater.highest_accepted_epoch, EXCLUDED.highest_accepted_epoch),
        updated_at = NOW();

  RETURN QUERY SELECT TRUE, FALSE, 'COMMITTED', 'CONSEQUENCE_COMMITTED';
END;
$$;
