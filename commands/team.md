---
description: LEANFLOW Team — turn the agent team on or off (auto | ask | off | always), pick a model profile (quality | balanced | saver), or show status
argument-hint: auto | ask | off | always | profile <quality|balanced|saver> | status
---

[leanflow:team $ARGUMENTS]

LEANFLOW applies this setting through its hook and puts the result in your context ("LEANFLOW team settings saved…"). Confirm it to the user in one line and do nothing else. If that note is missing, tell the user to run `node <LEANFLOW plugin folder>/hooks/team.js $ARGUMENTS` in a terminal.
