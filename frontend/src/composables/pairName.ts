import { seatsOfTeam, type Team } from "@maraffometro/shared";

/** "Anna & Carla": a team's two players, from the four by seat. */
export const pairName = (players: readonly { name: string }[], team: Team) =>
  seatsOfTeam(team).map((seat) => players[seat]!.name).join(" & ");
