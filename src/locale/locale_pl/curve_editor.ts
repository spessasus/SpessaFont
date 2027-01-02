export const CurveEditorLocale = {
    title: "Edycja krzywej",
    back: "Wstecz",
    name: "Nazwa krzywej",
    newCurve: "Nowa krzywa",
    standardHint:
        "To standardowa krzywa. Pierwsza zmiana utworzy z niej własną krzywą.",
    unused: "Żaden modulator nie używa tej krzywej",
    usedBy_one: "Używa jej {{count}} modulator",
    usedBy_few: "Używają jej {{count}} modulatory",
    usedBy_many: "Używa jej {{count}} modulatorów",
    usedBy_other: "Używa jej {{count}} modulatora",
    bipolarScale: "Skala dwubiegunowa",
    useCopy: "Użyj tu kopii",
    useCopyHint:
        "Daje temu modulatorowi jego własną krzywą, a pozostałe modulatory zachowują tę.",
    graph: "Krzywa. Strzałki przesuwają zaznaczone punkty, Page Up i Page Down zaznaczają inny punkt, a Delete go usuwa.",
    readout: "{{input}} → {{output}}%",
    percent: "{{percent}}%",

    mode: {
        label: "Co robi naciśnięcie krzywej",
        points: "Punkty",
        draw: "Rysuj",
        select: "Zaznacz",
        pointsHint:
            "Naciśnij krzywą, aby dodać punkt. Przeciągnij punkt, aby go przesunąć.",
        drawHint: "Narysuj krzywą odręcznie.",
        selectHint: "Przeciągnij ramkę wokół punktów, aby je zaznaczyć."
    },

    snap: {
        label: "Przyciąganie",
        off: "Wyłączone",
        values: "Całe wartości",
        grid: "Siatka"
    },

    point: {
        position: "Punkt {{number}} z {{count}}",
        selected_one: "Zaznaczono {{count}} punkt",
        selected_few: "Zaznaczono {{count}} punkty",
        selected_many: "Zaznaczono {{count}} punktów",
        selected_other: "Zaznaczono {{count}} punktu",
        count_one: "{{count}} punkt",
        count_few: "{{count}} punkty",
        count_many: "{{count}} punktów",
        count_other: "{{count}} punktu",
        previous: "Poprzedni punkt",
        next: "Następny punkt",
        input: "Wejście",
        output: "Wyjście",
        inputDown: "Zmniejsz wejście",
        inputUp: "Zwiększ wejście",
        outputDown: "Zmniejsz wyjście",
        outputUp: "Zwiększ wyjście",
        delete: "Usuń"
    },

    tools: {
        wholeCurve: "Narzędzia zmieniają całą krzywą.",
        selectedPart: "Narzędzia zmieniają zaznaczoną część.",
        shapes: "Kształty",
        linear: "Liniowa",
        concave: "Wklęsła",
        convex: "Wypukła",
        sCurve: "Krzywa S",
        steps: "Schodki",
        strength: "Siła: {{percent}}%",
        stepCount: "Schodki: {{count}}",
        flip: "Odbicie",
        reverse: "Odwróć",
        reverseHint: "Zamienia lewą stronę z prawą",
        upsideDown: "Do góry nogami",
        upsideDownHint: "Zamienia górę z dołem",
        mirrorLeft: "Odbij lewą połowę",
        mirrorLeftHint: "Kopiuje lewą połowę na prawą jako odbicie",
        mirrorRight: "Odbij prawą połowę",
        mirrorRightHint: "Kopiuje prawą połowę na lewą jako odbicie",
        scale: "Zakres wyjścia",
        lowest: "Najniższe wyjście",
        highest: "Najwyższe wyjście",
        fit: "Dopasuj",
        fitHint: "Rozciąga krzywą do tego zakresu wyjścia",
        clean: "Wygładzanie i upraszczanie",
        smooth: "Wygładź",
        smoothHint: "Zaokrągla rogi. Użyj ponownie, aby zaokrąglić mocniej.",
        simplify: "Uprość",
        simplifyHint: "Usuwa punkty, które prawie nie zmieniają krzywej",
        nothingChanged: "Nic się nie zmieniło."
    },

    text: {
        button: "Edytuj jako tekst…",
        title: "Krzywa jako tekst",
        hint: "Jeden punkt w wierszu: wejście od 0 do 128 (najwyższa wartość MIDI to 127), potem wyjście od {{lowest}} do 100%. Tekst można skopiować do innej krzywej albo wkleić dwie kolumny z arkusza.",
        points: "Punkty",
        badLine:
            "Wiersz {{line}} nie zawiera wejścia od 0 do 128 i wyjścia od {{lowest}} do 100.",
        tooFew: "Krzywa potrzebuje co najmniej dwóch punktów.",
        tooMany: "To więcej punktów, niż może mieć krzywa."
    },

    list: {
        title: "Własne krzywe",
        stat: "Własne krzywe:",
        new: "Nowa",
        uses: "Użycia: {{count}}",
        edit: "Edytuj {{name}}",
        duplicate: "Duplikuj {{name}}",
        delete: "Usuń {{name}}",
        deleteUsed: "Krzywą można usunąć, gdy nie używa jej żaden modulator",
        deleteUnused: "Usuń nieużywane ({{count}})",
        empty: "Ten bank nie ma własnych krzywych. Utwórz jedną tutaj albo edytuj krzywą modulatora."
    }
};
