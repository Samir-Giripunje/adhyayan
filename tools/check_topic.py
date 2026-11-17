#!/usr/bin/env python3
"""Swarm CI for one topic file: exercises execute, references resolve, questions are well-formed.

    python3 tools/check_topic.py topics/embeddings.json

Schema validation runs in the app (Notebook > Swarm contract) with Ajv against topic-schema.json.
"""
import contextlib
import io
import json
import re
import sys


def questions(t):
    for layer in t.get("layers", {}).values():
        for beat in layer["beats"]:
            for block in beat["blocks"]:
                if block["type"] in ("check", "predict"):
                    yield block["question"]
        yield from layer["checkpoint"]["questions"]
    yield from t.get("dpp_bank", [])
    yield from t.get("proof_pool", [])
    for d in t.get("anticipated_doubts", []):
        yield d["bridge"]["verify"]


def run_exercise(prelude, src, tests):
    ns = {}
    failed = []
    sink = io.StringIO()
    try:
        with contextlib.redirect_stdout(sink):
            exec(prelude, ns)
            exec(src, ns)
    except Exception as e:
        return [f"code: {type(e).__name__}: {e}"]
    for test in tests:
        try:
            with contextlib.redirect_stdout(sink):
                exec(test["code"], dict(ns))
        except Exception as e:
            failed.append(f"{test['id']}: {type(e).__name__}: {e}")
    return failed


def check(path):
    t = json.load(open(path))
    if t.get("schema_version") != "strata.topic/1":
        print(f"{path}: not a topic file, skipped")
        return True
    errors = []
    seen = {}

    def walk(o, where):
        if isinstance(o, dict):
            oid = o.get("id")
            if isinstance(oid, str) and re.match(r"^(q|b|v|ex|iq|d)-", oid):
                if oid in seen:
                    errors.append(f"duplicate id {oid}")
                seen[oid] = where
            for k, v in o.items():
                walk(v, f"{where}/{k}")
        elif isinstance(o, list):
            for i, v in enumerate(o):
                walk(v, f"{where}[{i}]")

    walk(t, "")
    text = json.dumps(t)
    kcs = {k["id"] for k in t["kcs"]}
    mcs = {m["id"] for m in t.get("misconceptions", [])}
    for ref in set(re.findall(r'"(kc-[a-z0-9-]+)"', text)) - kcs:
        errors.append(f"unknown KC {ref}")
    for ref in set(re.findall(r'"(mc-[a-z0-9-]+)"', text)) - mcs:
        errors.append(f"unknown misconception {ref}")
    terms = {g["term"].lower() for g in t.get("glossary", [])} | {a.lower() for g in t.get("glossary", []) for a in g.get("aliases", [])}
    for term in set(re.findall(r"\[\[([^\]]+)\]\]", text)):
        if term.lower() not in terms:
            errors.append(f"glossary link [[{term}]] has no entry")
    for q in questions(t):
        n_correct = sum(1 for o in q.get("options", []) if o.get("correct"))
        if q["kind"] == "mcq" and n_correct != 1:
            errors.append(f"{q['id']}: mcq needs exactly one correct option")
        if q["kind"] == "multi" and n_correct < 1:
            errors.append(f"{q['id']}: multi needs at least one correct option")
        if q["kind"] == "order" and sorted(q["answer"]["sequence"]) != sorted(o["id"] for o in q["options"]):
            errors.append(f"{q['id']}: order sequence must list every option once")
    beats = {b["id"] for L in t.get("layers", {}).values() for b in L["beats"]}
    for d in t.get("anticipated_doubts", []):
        if d["beat"] not in beats:
            errors.append(f"{d['id']}: unknown beat {d['beat']}")
    rw = t.get("real_world", {})
    fms = {f["id"] for f in rw.get("failure_modes", [])}
    srcs = {s["id"] for s in t.get("sources", [])}
    for cs in rw.get("case_studies", []):
        errors += [f"{cs['id']}: unknown failure mode {f}" for f in cs["failure_modes"] if f not in fms]
        errors += [f"{cs['id']}: unknown source {s}" for s in cs.get("sources", []) if s not in srcs]

    hands_on = t.get("hands_on")
    if hands_on and hands_on["runtime"] == "pyodide-0.27":
        prelude = hands_on.get("prelude", "")
        for ex in hands_on["exercises"]:
            sol = run_exercise(prelude, ex["solution"], ex["tests"])
            if sol:
                errors.append(f"{ex['id']}: reference solution fails {sol}")
            starter = run_exercise(prelude, ex["starter"], ex["tests"])
            if ex["stage"] != "worked" and not starter:
                errors.append(f"{ex['id']}: starter already passes every test")
            print(f"  {ex['id']:<20} solution {'PASS' if not sol else 'FAIL'}  starter fails {len(starter)}/{len(ex['tests'])}")

    n_q = sum(1 for _ in questions(t))
    print(f"{path}: {len(seen)} ids, {len(kcs)} KCs, {n_q} questions")
    for e in errors:
        print("  ERROR", e)
    return not errors


if __name__ == "__main__":
    ok = all(check(p) for p in sys.argv[1:] or ["topics/embeddings.json"])
    sys.exit(0 if ok else 1)
