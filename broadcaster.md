# Broadcast to bot users

Put your post in `post.txt`. It will be sent as plain text. To include a photo,
add `--image photo.jpg`; the post becomes the photo caption. Text posts can be
up to 4,096 characters, captions up to 1,024, and photos up to 10 MB.

Run the commands below from the MemePlex project directory. Each run prints the
total number of users, the selected audience, and the delivery results.

## Test before sending

```bash
npm run broadcast -- post.txt --image photo.jpg --test @klntsky
```

This sends the post only to `@klntsky`. The test user must have started the bot.
Omit `--image photo.jpg` for a text-only post.

## Send to everyone

```bash
npm run broadcast -- post.txt --image photo.jpg
```

Without `--test` or range flags, the post goes to every registered bot user.

## Send in batches

First save a broadcast:

```bash
npm run broadcast -- post.txt --image photo.jpg --create announcement.json
```

This saves the post and its audience without sending. Use a new filename for
each broadcast. The saved post and audience stay the same across batches, even
if you edit `post.txt` or new users join the bot. Users are ordered by their total
inline and in-bot interactions, most active first. Users with equal totals are
ordered by their Telegram ID. This order is fixed when you create the broadcast;
existing broadcasts keep their original order.

Test the saved broadcast:

```bash
npm run broadcast -- --run announcement.json --test @klntsky
```

Send to the first 100 users, then to the rest:

```bash
npm run broadcast -- --run announcement.json --from 1 --to 100
npm run broadcast -- --run announcement.json --from 101
```

Ranges refer to positions in the saved recipient list, starting at 1. Both ends
are included. `--to 100` starts at the first user; `--from 101` continues to the
last. Choose bounds within the reported total.

To send the saved broadcast to everyone:

```bash
npm run broadcast -- --run announcement.json
```

Saved broadcasts remember who received the post. Running the same command again
or using overlapping ranges skips those users. After a batch, you can run
without range flags to reach everyone remaining. Test users and admins are
allowed to receive the same broadcast again.

## Choose recipients with Send / Skip

```bash
npm run broadcast -- --run announcement.json --interactive --admin @klntsky
```

Open the bot chat as `@klntsky`. You will see recipients one at a time in the
saved order. Newly created broadcasts show each user's interaction count and
start with the most active users. You have two buttons:

- **Send** sends the broadcast to that user.
- **Skip** permanently excludes that user from this saved broadcast.

The chosen admin must have started the bot and be in the saved audience. They
receive the review prompts and completion summary, and are excluded from the
broadcast itself. Add `--from` and `--to` to review only a batch.

Keep the CLI open while reviewing and leave the bot running. The CLI sends the
posts when you approve them. Press Ctrl-C to stop. Starting a saved broadcast
again presents only users who have not received it and have not been skipped.
Running it without `--interactive` also excludes skipped users. Skip decisions
apply to this broadcast only, including later test sends to that user.

You can also review a post directly:

```bash
npm run broadcast -- post.txt --image photo.jpg --interactive --admin @klntsky
```

## Check delivery

The CLI shows each delivery attempt and ends with sent, failed, and skipped
counts. Failed deliveries are logged and sending continues with the next user.

For saved broadcasts, the delivery log is next to the broadcast file:
`announcement.json.jsonl`. Direct sends print their log location under `logs/`.
You can resume a saved broadcast with the same command. If a delivery's outcome
is uncertain after an interruption or connection error, that user is excluded
from later runs to prevent a possible duplicate. Direct sends do not keep this
history; use a saved broadcast when you may need to resume.
