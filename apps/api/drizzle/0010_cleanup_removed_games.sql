-- Remove historical matches of removed mini-games ('wordle' and classic 'uno')
DELETE FROM `game_matches` WHERE `game_id` IN ('wordle', 'uno');
