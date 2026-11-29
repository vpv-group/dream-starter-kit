"""Mechanical rewrites for a vercel/ai-chatbot snapshot (see ../VENDOR.md).

Usage: python3 -I scripts/vendor-codemod.py <dir with components/ hooks/ lib/ artifacts/>

Rewrites the tree in place. A file that now uses API_BASE/CHAT_PATH without
importing it gets a `// CODEMOD-NEEDS-IMPORT: ...` first line; the three-way
merge usually brings the kit's import along, otherwise add it by hand.
"""
import os, re, sys
root = sys.argv[1]
TREES = ("components", "hooks", "lib", "artifacts")
B = r'\$\{process\.env\.NEXT_PUBLIC_BASE_PATH \?\? ""\}'
def rel(frm_dir, target):
    r = os.path.relpath(os.path.join(root, target), frm_dir)
    return r if r.startswith(".") else "./" + r
for t in TREES:
    for d, _, fs in os.walk(os.path.join(root, t)):
        for f in fs:
            if not re.search(r"\.(tsx?|js)$", f): continue
            p = os.path.join(d, f); s = open(p).read(); o = s
            s = re.sub(r'(["\'])@/((?:components|hooks|lib|artifacts)/[^"\']+)\1',
                       lambda m: m.group(1) + rel(d, m.group(2)) + m.group(1), s)
            s = s.replace('from "framer-motion"', 'from "motion/react"')
            s = re.sub(r'import (cx|cn) from "classnames";', r'import { clsx as \1 } from "clsx";', s)
            # URL bases
            s = re.sub(B + r'/api/chat\?id=', '${API_BASE}/thread?id=', s)
            s = re.sub(B + r'/api/chat(?=`)', '${API_BASE}/stream', s)
            s = re.sub(B + r'/api/', '${API_BASE}/', s)
            s = re.sub(B + r'/chat/', '${CHAT_PATH}/', s)
            s = re.sub(B + r'/(?=`)', '${CHAT_PATH}', s)
            s = re.sub(r'`/chat/\$\{', '`${CHAT_PATH}/${', s)
            s = s.replace('from "zod";', 'from "zod/v4";')
            s = s.replace('import { toast } from "sonner";', 'import { toast } from "@acme/ui/toast";')
            s = s.replace('import { toast as sonnerToast } from "sonner";', 'import { toast as sonnerToast } from "@acme/ui/toast";')
            if s != o:
                need = [n for n in ("API_BASE", "CHAT_PATH") if "${" + n in s and not re.search(r'import \{[^}]*\b' + n + r'\b', s)]
                if need and not p.endswith("lib/constants.ts"):
                    s = "// CODEMOD-NEEDS-IMPORT: " + ", ".join(need) + "\n" + s
                open(p, "w").write(s)
