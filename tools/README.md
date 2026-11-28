# Rebuilding the species list

Run from the repo root after downloading a fresh eBird bar chart for Gwinnett County (US-GA-135):

    python3 tools/1_parse_barchart.py data/ebird-barchart-US-GA-135.txt
    python3 tools/2_assign_scope_season.py
    python3 tools/3_build_species_json.py


Manual overrides (rarity bumps, Backyard list, excluded escapes) live inside the scripts.
    python3 tools/4_add_card_data.py   # types + facts for Birddex cards
