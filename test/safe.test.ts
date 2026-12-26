import assert from "node:assert/strict";
import { test } from "node:test";
import { harmlessAlways, onlyReads } from "../src/core/safe.ts";

const project = "/home/me/shop";

test("plain reading is allowed", () => {
  for (const command of [
    "pwd", "ls", "ls -la", "ls -la /home/me/shop", "ls /etc", "cat README.md", "cat src/search.js package.json", "cat /home/me/shop/src/a.ts",
    "head -20 README.md", "head -n 20 README.md", "tail -5 src/a.ts", "wc -l src/a.ts", "grep -n search src/search.js", 'grep -n "add to cart" src/cart.ts',
    'rg -n "search" -S', "rg -n search src", "rg --files", "rg -t ts useAuth", "find . -maxdepth 3 -type f -name '*.test.*'", 'find . -maxdepth 2 -name "package.json"', "cat src/*.js", "sed -n '1,200p' src/search.js", "sed -n 40p src/a.ts",
  ]) assert.equal(onlyReads(command, project), true, command);
});

test("everything else is asked about", () => {
  for (const command of [
    // changes things
    "rm -rf build", "npm install x", "touch a", "mv a b", "git push", "git status", "git log", "sed -i s/a/b/ x", "sed -n '1,5p;w out' x", "sed -n '1e rm x' a", "sed -n -i 1p a", "sed -n 1p .env", "sed -n 1p", "tee a", "node x.js", "",
    // writes or runs through a harmless looking command
    "cat a > b", "cat a >> b", "ls $(rm x)", "ls `rm x`", "ls; rm x", "ls && rm x", "cat a | sh", "ls\nrm x", "find . -delete", "find . -exec rm {} +", "find . -fprint x", "rg --pre sh x", "rg --hostname-bin x y", "tail -f x",
    // the same, written so that a list of forbidden words misses it
    'find . -de"lete"', "find . -{delete,print}", "find . -ex\\ec rm {} +", 'find . "-delete"', "find . '-exec' rm", 'rg --pr"e"=./x.sh foo', "l''s; rm x", "cat ${HOME}/x", "FOO=1 cat a",
    // private files and other folders
    "cat .env", "cat .e*", "cat ./.env", "cat src/../.env", "cat ../x", "cat ~/.ssh/id_rsa", "cat /etc/passwd", 'head "/home/me/.ssh/id_rsa"', "cat </etc/passwd", "grep -rn KEY .", "grep KEY .env", "rg --hidden KEY", "rg -uu KEY", "rg KEY /etc", "rg -g .env KEY", "rg -g '*' KEY", "cat /home/me/shop2/a", "cat /home/me/shop/.env", "ls ../..",
  ]) assert.equal(onlyReads(command, project), false, command);
});

test("only programs that can't do harm are always allowed without asking back", () => {
  for (const covers of [["df"], ["lsblk", "echo", "df", "tail"], ["git status"]]) assert.equal(harmlessAlways(covers), true, covers.join());
  for (const covers of [[], ["rm"], ["df", "sudo"], ["git push"], ["find"], ["everything"], ["npm install"]]) assert.equal(harmlessAlways(covers), false, covers.join());
});
