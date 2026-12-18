-- PostgreSQL design for the multi-player version. The local demo does not run this.
CREATE TABLE players (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    display_name varchar(60) NOT NULL,
    email varchar(254) NOT NULL UNIQUE,
    password_hash text NOT NULL
);

-- The organizer and their existing friends count as one group.
CREATE TABLE matches (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    organizer_id bigint NOT NULL REFERENCES players(id),
    pitch varchar(45) NOT NULL,
    neighborhood varchar(35) NOT NULL,
    city varchar(50) NOT NULL CHECK (length(trim(city)) > 0),
    kickoff timestamptz NOT NULL,
    team_size smallint NOT NULL CHECK (team_size IN (5, 6, 7)),
    group_size smallint NOT NULL CHECK (group_size BETWEEN 1 AND 2 * team_size),
    level varchar(20) NOT NULL,
    price_mad smallint NOT NULL CHECK (price_mad BETWEEN 0 AND 999)
);

-- A player may ask to join a specific game only once.
CREATE TABLE join_requests (
    match_id bigint REFERENCES matches(id) ON DELETE CASCADE,
    player_id bigint REFERENCES players(id) ON DELETE CASCADE,
    status varchar(10) NOT NULL CHECK (status IN ('pending', 'accepted', 'declined')),
    PRIMARY KEY (match_id, player_id)
);

CREATE TABLE saved_matches (
    match_id bigint REFERENCES matches(id) ON DELETE CASCADE,
    player_id bigint REFERENCES players(id) ON DELETE CASCADE,
    PRIMARY KEY (match_id, player_id)
);

-- When accepting a player, the backend must lock the match row, exclude
-- the organizer and check group_size + accepted requests against capacity.
CREATE INDEX upcoming_games ON matches (city, kickoff);
