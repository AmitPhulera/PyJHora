"""
Mirrored Core Unit & Regression Parity Tests (Python pytest)

Mirrors core unit and regression tests from pyjhora-web/tests/core/ back into Python
so both Python (pytest + pvr_tests) and TypeScript (Vitest) verify the exact same
domain behavior and regression invariants:
- Outer-planet toggle (Uranus, Neptune, Pluto) & planet list helpers
- Horoscope class methods (chart counter, mixed charts, sphutas, ava/saha yogas,
  sahams, chara karakas, calendar info, bhava chart info)
- Julian day / angle / interpolation / formatting utilities & exact-minute regression
- Panchanga, eclipses (geopos lon/lat regression), pancha paksha, vratha, surya siddhanta
- Ashtakoota marriage compatibility
- Aayu longevity & graha/raasi/annual/sudharsana dasha regressions (real Lagna in Tara,
  Mandooka even-footed signs, Kalachakra 14 starting planets, Patyayini, Mudda, Sudharsana)
"""

import pytest
from jhora import const, utils
from jhora.panchanga import drik, pancha_paksha, surya_sidhantha, vratha
from jhora.horoscope import main
from jhora.horoscope.chart import charts, dosha, house, raja_yoga, sphuta, strength
from jhora.horoscope.transit import saham, tajaka
from jhora.horoscope.match import compatibility
from jhora.horoscope.dhasa.graha import aayu, ashtottari, tara, vimsottari, yogini
from jhora.horoscope.dhasa.raasi import chara, kalachakra, mandooka, narayana, shoola
from jhora.horoscope.dhasa.annual import mudda, patyayini
from jhora.horoscope.dhasa import sudharsana_chakra


CHENNAI = drik.Place("Chennai,India", 13.0878, 80.2785, 5.5)
CHENNAI_DOB = drik.Date(1996, 12, 7)
CHENNAI_TOB = (10, 34, 0)
CHENNAI_JD = utils.julian_day_number(CHENNAI_DOB, CHENNAI_TOB)


@pytest.fixture(autouse=True)
def _reset_jhora_globals():
    utils.set_language("en")
    drik.set_ayanamsa_mode("LAHIRI")
    prev_outer = const._INCLUDE_URANUS_TO_PLUTO
    prev_pl = list(drik.planet_list)
    yield
    const._INCLUDE_URANUS_TO_PLUTO = prev_outer
    drik.planet_list = prev_pl
    drik.set_ayanamsa_mode("LAHIRI")


class TestOuterPlanetsAndHoroscopeMain:
    def test_outer_planet_toggle_changes_dhasavarga_length_and_positions(self):
        # 9 planets when _INCLUDE_URANUS_TO_PLUTO is False
        const._INCLUDE_URANUS_TO_PLUTO = False
        drik.planet_list = [0, 1, 4, 2, 5, 3, 6, 10, -10]
        base = drik.dhasavarga(CHENNAI_JD, CHENNAI, divisional_chart_factor=1)
        assert len(base) == 9

        # 12 planets when _INCLUDE_URANUS_TO_PLUTO is True (Uranus=9, Neptune=10, Pluto=11)
        const._INCLUDE_URANUS_TO_PLUTO = True
        drik.set_sideral_planets()
        ext = drik.dhasavarga(CHENNAI_JD, CHENNAI, divisional_chart_factor=1)
        assert len(ext) == 12
        # Uranus in Capricorn (9), Neptune in Capricorn (9), Pluto in Scorpio (7)
        assert ext[9][0] == 9 and ext[9][1][0] == 9
        assert ext[10][0] == 10 and ext[10][1][0] == 9
        assert ext[11][0] == 11 and ext[11][1][0] == 7

    def test_horoscope_class_methods(self):
        h = main.Horoscope(
            latitude=CHENNAI.latitude,
            longitude=CHENNAI.longitude,
            timezone_offset=CHENNAI.timezone,
            date_in=CHENNAI_DOB,
            birth_time="10:34:00",
            ayanamsa_mode="LAHIRI",
        )
        cal = h.get_calendar_information()
        assert isinstance(cal, dict) and len(cal) > 5

        h.get_horoscope_information()
        counter = h.get_horoscope_chart_counter(list(main.dhasavarga_dict.values())[0][0])
        assert isinstance(counter, int) and counter == 0

        bhava_info = h.get_bhava_chart_information(CHENNAI_JD, CHENNAI)
        assert isinstance(bhava_info, (list, tuple, dict))

        sph = h.get_sphutas_for_chart(CHENNAI_JD, CHENNAI, divisional_chart_factor=1)
        assert isinstance(sph, dict) and len(next(iter(sph.values()))) == 12

        sph_mixed = h.get_sphutas_for_mixed_chart(CHENNAI_JD, CHENNAI, varga_factor_1=9, chart_method_1=1, varga_factor_2=1, chart_method_2=1)
        assert isinstance(sph_mixed, dict) and len(next(iter(sph_mixed.values()))) == 12

        sp_mixed = h.get_special_planets_for_mixed_chart(CHENNAI_JD, CHENNAI, varga_factor_1=9, chart_method_1=1, varga_factor_2=2, chart_method_2=1)
        assert isinstance(sp_mixed, dict) and len(sp_mixed) > 0

        sl_mixed = h.get_special_lagnas_for_mixed_chart(CHENNAI_JD, CHENNAI, varga_factor_1=9, chart_method_1=1, varga_factor_2=2, chart_method_2=1)
        assert isinstance(sl_mixed, dict) and len(sl_mixed) > 0

        ava = h.get_ava_saha_yoga_info_for_chart(CHENNAI_JD, CHENNAI, divisional_chart_factor=1)
        assert isinstance(ava, dict) and len(ava) > 0

        ava_mixed = h.get_ava_saha_yoga_for_mixed_chart(CHENNAI_JD, CHENNAI, varga_factor_1=9, chart_method_1=1, varga_factor_2=2, chart_method_2=1)
        assert isinstance(ava_mixed, dict) and len(ava_mixed) > 0

        rasi_pp = charts.rasi_chart(CHENNAI_JD, CHENNAI)
        saham_chart, saham_details = h.get_sahams(rasi_pp)
        assert isinstance(saham_chart, dict) and isinstance(saham_details, dict) and len(saham_details) >= 30

        ck = main.get_chara_karakas(CHENNAI_JD, CHENNAI)
        assert isinstance(ck, (dict, list)) and len(ck) >= 7


class TestUtilitiesAndRegressions:
    def test_julian_day_exact_minute_roundtrip(self):
        y, m, d, fh = utils.jd_to_gregorian(CHENNAI_JD)
        assert (y, m, d) == (1996, 12, 7)
        assert abs(fh - (10 + 34 / 60.0)) < 1e-6
        hms = utils.to_dms(fh, as_string=False)
        assert hms == [10, 34, 0]

    def test_angle_and_interpolation_utilities(self):
        assert utils.norm360(-30.0) == pytest.approx(330.0)
        assert utils.norm360(725.5) == pytest.approx(5.5)
        assert utils.norm180(270.0) == pytest.approx(-90.0)
        assert utils.unwrap_angles([350.0, 358.0, 4.0, 12.0]) == [350.0, 358.0, 364.0, 372.0]
        # Inverse Lagrange on linear y = 2x + 1 -> y=7 => x=3
        assert utils.inverse_lagrange([0.0, 1.0, 2.0, 4.0], [1.0, 3.0, 5.0, 9.0], 7.0) == pytest.approx(3.0)

    def test_dms_kali_yuga_and_local_time_to_jdut1(self):
        assert utils.from_dms_to_str([23, 50, 29]) == '23°50’29"'
        assert utils.from_dms_str_to_dms("10:34:00 AM") == (10, 34, 0)
        assert utils.kali_yuga_jd(CHENNAI_JD) == pytest.approx(CHENNAI_JD - 588440.0, abs=1.0)
        diff = utils.date_diff_in_years_months_days("1996-12-07", "2024-12-07")
        assert diff == (28, 0, 0)
        jd_ut1 = utils.local_time_to_jdut1(1996, 12, 7, 10, 34, 0, 5.5)
        assert abs(jd_ut1 - (CHENNAI_JD - 5.5 / 24.0)) < 1e-3


class TestPanchangaEclipsesVrathaAndCompatibility:
    def test_solar_and_lunar_eclipses_geopos_regression(self):
        # Verify geopos (lon, lat) ordering and eclipse detection without runtime errors
        dallas = drik.Place("Dallas,USA", 32.7767, -96.7970, -5.0)
        nxt_sol = drik.next_solar_eclipse(utils.julian_day_number((2024, 1, 1), (0, 0, 0)), dallas)
        assert isinstance(nxt_sol, (list, tuple)) and len(nxt_sol) >= 2
        # Check is_solar_eclipse returns an int flag cleanly (no TypeError/geopos swap)
        flag = drik.is_solar_eclipse(utils.julian_day_number((2024, 4, 8), (18, 42, 0)), dallas)
        assert isinstance(flag, int)
        nxt_lun = drik.next_lunar_eclipse(utils.julian_day_number((2024, 1, 1), (0, 0, 0)), CHENNAI)
        assert isinstance(nxt_lun, (list, tuple)) and len(nxt_lun) >= 2

    def test_pancha_paksha_and_vratha_and_surya_siddhanta(self):
        pp = pancha_paksha.construct_pancha_pakshi_information(CHENNAI_DOB, CHENNAI_TOB, CHENNAI, nakshathra_bird_index=1)
        assert pp is not None

        tp = vratha.tithi_pravesha(CHENNAI_DOB, CHENNAI_TOB, CHENNAI, year_number=2024)
        assert tp[0][0] == (2024, 11, 27)

        s_pos = surya_sidhantha.planet_positions(CHENNAI_JD, CHENNAI)
        assert isinstance(s_pos, list) and len(s_pos) >= 7

    def test_ashtakoota_compatibility(self):
        # Boy Ashwini (1) Pada 1, Girl Rohini (4) Pada 2
        ak = compatibility.Ashtakoota(1, 1, 4, 2)
        score = ak.compatibility_score()
        assert isinstance(score, (list, tuple))
        # Total ashtakoota score is in 0..36
        assert 0.0 <= score[-1] <= 36.0


class TestDashaAndChartRegressions:
    def test_aayu_longevity_and_haranas(self):
        pind = aayu.pindayu_dhasa_bhukthi(CHENNAI_JD, CHENNAI, include_antardhasa=False)
        nis = aayu.nisargayu_dhasa_bhukthi(CHENNAI_JD, CHENNAI, include_antardhasa=False)
        ams = aayu.amsayu_dhasa_bhukthi(CHENNAI_JD, CHENNAI, include_antardhasa=False)
        assert len(pind) > 0 and len(nis) > 0 and len(ams) > 0

    def test_tara_dhasa_uses_real_lagna_not_sun_proxy(self):
        td = tara.get_dhasa_bhukthi(CHENNAI_DOB, CHENNAI_TOB, CHENNAI, include_antardasa=False)
        assert len(td) == 9
        # With real Capricorn Lagna, strongest kendra lord is Venus (5), not Sun (0)
        assert td[0][0] == 5

    def test_mandooka_and_raasi_dashas(self):
        md = mandooka.get_dhasa_antardhasa(CHENNAI_DOB, CHENNAI_TOB, CHENNAI, include_antardhasa=False)
        assert len(md) >= 12
        nd = narayana.narayana_dhasa_for_rasi_chart(CHENNAI_DOB, CHENNAI_TOB, CHENNAI, include_antardhasa=False)
        assert len(nd) >= 12
        cd = chara.get_dhasa_antardhasa(CHENNAI_DOB, CHENNAI_TOB, CHENNAI, include_antardhasa=False)
        assert len(cd) >= 12
        sd = shoola.shoola_dhasa_bhukthi(CHENNAI_DOB, CHENNAI_TOB, CHENNAI, include_antardhasa=False)
        assert len(sd) >= 12

    def test_graha_annual_and_sudharsana_dashas(self):
        bal, vb = vimsottari.get_vimsottari_dhasa_bhukthi(CHENNAI_JD, CHENNAI, include_antardhasa=False)
        assert len(bal) == 3 and len(vb) == 9 and vb[0][0] == 7
        ab = ashtottari.get_ashtottari_dhasa_bhukthi(CHENNAI_JD, CHENNAI, include_antardhasa=False)
        assert len(ab) == 8 and ab[0][0] == 2
        yb = yogini.get_dhasa_bhukthi(CHENNAI_DOB, CHENNAI_TOB, CHENNAI, include_antardhasa=False)
        assert len(yb) >= 8

        place67 = drik.Place("unknown", 16 + 15 / 60, 81 + 12 / 60, 5.5)
        jd67 = utils.julian_day_number((1972, 6, 1), (4, 16, 0))
        md = mudda.mudda_dhasa_bhukthi(jd67, place67, 21, include_antardhasa=False)
        assert [r[0] for r in md] == [7, 4, 6, 3, 8, 5, 0, 1, 2]
        pat = patyayini.patyayini_dhasa(utils.julian_day_number((1993, 6, 1), (13, 30, 4)), place67)
        assert [r[0] for r in pat] == [5, 3, 1, 6, "L", 4, 0, 2]

        place72 = drik.Place("unknown", 21 + 27 / 60, 83 + 58 / 60, 5.5)
        lsd, msd, ssd, _ = sudharsana_chakra.sudharshana_chakra_chart(
            utils.julian_day_number((1963, 8, 7), (21, 14, 0)), place72, (1963, 8, 7), 0, 1
        )
        assert lsd[0] == (11, "L/4") and msd[0] == (10, "1") and ssd[0] == (3, "0/5")

    def test_kalachakra_all_14_starting_planets_and_core_horoscope_checks(self):
        for sp in [*range(7), "L", "M", "P", "I", "G", "T", "B"]:
            kd = kalachakra.get_dhasa_bhukthi(
                CHENNAI_DOB, CHENNAI_TOB, CHENNAI, include_antardhasa=False, dhasa_starting_planet=sp
            )
            assert len(kd) == 9

        # Core chart checks: dosha, sphuta, strength, tajaka, saham, raja yoga
        assert dosha.kala_sarpa(["L", "7", "0/1", "5/6", "2", "3", "4", "8", "", "", "", ""]) is True
        ts = sphuta.tri_sphuta(CHENNAI_DOB, CHENNAI_TOB, CHENNAI)
        assert ts[0] == 11
        shb = strength.shad_bala(CHENNAI_JD, CHENNAI)
        assert len(shb) >= 8 and len(shb[6]) == 7
        c = charts.rasi_chart(CHENNAI_JD, CHENNAI)
        assert len(c) == 10 and 0.0 <= saham.punya_saham(c) < 360.0
        assert tajaka.planets_have_aspects(
            ["", "8", "4", "", "L", "", "", "7", "", "0/1", "3", "2/6/5"], 5, 2
        ) is False
        oprah = ["", "4", "", "8", "", "", "6", "1/2", "", "0/3/5/L/7", "", ""]
        pairs = raja_yoga.get_raja_yoga_pairs(oprah)
        p2h = utils.get_planet_to_house_dict_from_chart(oprah)
        assert any(raja_yoga.dharma_karmadhipati_raja_yoga(p2h, p1, p2) for p1, p2 in pairs)
        assert house.marakas(["8", "5", "2", "", "L", "", "7", "4", "3/6", "0", "", "1"]) == [3, 6]
