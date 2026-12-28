export type StyleKey = "accent" | "surface" | "text" | "font";

const GROUPS: [gaps: StyleKey[], kinds: string][] = [
  [["accent"], "article news_bar price_candles for_and_against myth_and_fact text social broll_card"],
  [["font"], "backdrop_threads backdrop_dots backdrop_shapes"],
  [["surface"], "post_stack picture_cards picture_reel picture_wall picture_years word_collage evidence_board meet time_journey logo_reveal intro_card outro_card topic_bar figure_row year_roll find_bar photo_flash keynote_headline turning_badge glass_panel live_pill glass_name voice_note now_playing ai_prompt dot_matrix photo_pile keyboard_keys calendar_page icon_badge browser code terminal search_bar notifications chat click post progress_bar subscribe where_to_follow solid_columns overlap podium roadmap before_and_after video_player incoming_call qr_code ticket route record_player pointer_label milestone typewriter callout"],
  [["text"], "text_rows stacked_type"],
  [["accent", "surface"], "read_along phrase_match web_search comment_stream headline_cuts logo_bug giant_title tile_swap letter_field share_price task_pill prompt_pill source_label cinema_bars spreadsheet receipt weather targeting"],
  [["accent", "text"], "video_in_type"],
  [["surface", "text"], "editorial_headline slab_title flap_board deep_type designer_cursor fading_lines globe scribble torn_paper cutout_letters sticky_note word_reveal highlighter scramble sliced_title wave_text shine_text outline_fill echo_text word_swap sticker_text rolling_number world_map magazine_cover balloon_letters"],
  [["text", "font"], "backdrop_waves backdrop_lava backdrop_contours backdrop_tiles backdrop_tunnel backdrop_mesh backdrop_beams backdrop_silk backdrop_aurora backdrop_grid backdrop_sunburst"],
  [["accent", "surface", "text"], "hand_list neon_sign viewfinder camcorder credits film_countdown letter_tiles chalkboard rubber_stamp glitch_title"],
  [["surface", "text", "font"], "web_of_dots backdrop_flowchart live_reactions glowing_edges burst confetti spotlight moving_arrows pulse_rings twinkles border voice_visualiser fireworks backdrop_stars annotation"],
  [["accent", "surface", "text", "font"], "peeking_eyes lens_flare light_sweep speed_lines falling backdrop_dither media"],
];

/**
 * Colours and fonts that do nothing on a graphic, because it has none, or because it brings a
 * setting of its own for them. Properties leaves these rows out. Measured, not decided: the
 * test beside this file draws every graphic with and without each, and fails when this is wrong.
 */
export const STYLE_GAPS: Record<string, readonly StyleKey[]> = Object.fromEntries(GROUPS.flatMap(([gaps, kinds]) => kinds.split(" ").map((kind) => [kind, gaps])));
