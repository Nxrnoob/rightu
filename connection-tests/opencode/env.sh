#!/bin/sh
# usage: env.sh oc|kl cmd args... ; runs cmd with a clean, isolated environment
B=${TEST_DIR:?set TEST_DIR to an empty test folder}
d=$1; shift
cd $B/project || exit 1
exec env -i PATH="$PATH" TERM=dumb LANG=C.UTF-8 HOME=$B/$d/home XDG_DATA_HOME=$B/$d/data XDG_STATE_HOME=$B/$d/state XDG_CONFIG_HOME=$B/$d/config XDG_CACHE_HOME=$B/$d/cache XDG_RUNTIME_DIR=$B/$d/run \
 OPENCODE_DISABLE_AUTOUPDATE=1 KILO_DISABLE_AUTOUPDATE=1 "$@"
