// =====================================================================
// script.js – makes the map interactive
//
// The big idea:
//   1. data/europe_1848.geojson holds the SHAPES (borders) of each state.
//   2. data/entities.json holds the INFORMATION about each state.
//   3. Both use the same "id" (e.g. "kingdom_of_france") so we can match them up.
// =====================================================================


// ---------- 1. Create the map ----------

// L.map('map') tells Leaflet to draw a map inside <div id="map">.
// setView([latitude, longitude], zoom) chooses where it starts.
const map = L.map('map', {
  minZoom: 4,
  maxZoom: 9,
  // maxBounds stops the user from dragging the map too far away.
  // The data is cut off in a rectangle, so this keeps those straight edges out of sight.
  // Format: [[south, west], [north, east]]
  maxBounds: [[28, -25], [72, 60]],
  maxBoundsViscosity: 1.0   // 1.0 = the edge is a hard wall
}).setView([50, 15], 4);

// Note: we deliberately do NOT add modern map tiles (like OpenStreetMap),
// because they would show today's borders and place names underneath ours.
// The sea colour comes from #map's background in style.css.


// ---------- 2. Colours and styles ----------

// The normal look of a state.
function defaultStyle(feature) {
  return {
    fillColor: '#e8d9b5',
    fillOpacity: 1,
    color: '#5a4632',   // border colour
    weight: 1           // border thickness
  };
}

// How a state looks while the mouse is over it.
const hoverStyle = {
  fillColor: '#d9b77a',
  weight: 2
};

// How a selected (clicked) state looks.
const selectedStyle = {
  fillColor: '#b5533c',
  weight: 2
};


// ---------- 3. Variables we need later ----------

let entities = {};         // will hold everything from entities.json
let statesLayer = null;    // will hold the Leaflet layer with all the state shapes
let allShapes = [];        // EVERY clickable shape: the states plus clickable overlays
let selectedShapes = [];   // the shapes that are currently highlighted


// ---------- 4. The info panel ----------

// Fill the side panel with information about one entity.
function showInfo(id) {
  // If there's no entry for this id, show a helpful message instead of crashing.
  const info = entities[id] || {
    name: 'No information yet',
    summary: 'Add an entry for "' + id + '" in entities.json.',
    key_events: []
  };

  // Swap the welcome panel for the state's information, and scroll the panel to the top.
  document.getElementById('info-placeholder').hidden = true;
  document.getElementById('info-content').hidden = false;
  document.getElementById('info-panel').scrollTop = 0;

  // Put the text into each element. "|| '—'" means: if it's empty, show a dash.
  document.getElementById('info-name').textContent = info.name;
  document.getElementById('info-local-name').textContent =
    (info.local_name && info.local_name !== info.name) ? info.local_name : '';
  document.getElementById('info-capital').textContent = info.capital || '—';
  document.getElementById('info-government').textContent = info.government || '—';
  document.getElementById('info-ruler').textContent = info.ruler || '—';
  document.getElementById('info-revolutionary-status').textContent =
    info.revolutionary_status || '—';

  // "|| info.background" means: if there's no "summary" yet, use the old
  // "background" field instead, so entries written before the rename still show.
  document.getElementById('info-summary').textContent =
    info.summary || info.background || '—';

  // The flag. If "flag" in entities.json is empty, hide the image.
  const flag = document.getElementById('info-flag');
  if (info.flag) {
    flag.src = info.flag;                  // e.g. "flags/kingdom_of_france.svg"
    flag.alt = 'Flag of ' + info.name;     // text for screen readers
    flag.hidden = false;
    // If the image file can't be found (e.g. a typo in the path), hide it
    // instead of showing a broken-image icon. Check the console for the path.
    flag.onerror = function () {
      console.warn('Flag image not found: ' + info.flag);
      flag.hidden = true;
    };
  } else {
    flag.hidden = true;
    flag.removeAttribute('src');           // so the previous state's flag doesn't linger
  }

  // If this entity belongs to larger ones (e.g. Wallachia → Ottoman Empire, or
  // Holstein → Denmark AND the German Confederation), show a link for each.
  // Clicking a link SELECTS that larger entity and all of its parts.
  const parentText = document.getElementById('info-parent');
  parentText.innerHTML = '';                       // clear the old links
  const parents = getParents(id);
  if (parents.length > 0) {
    parentText.append('Part of: ');
    parents.forEach(function (parentId, index) {
      if (index > 0) {
        parentText.append(', ');                   // comma between links
      }
      const link = document.createElement('a');
      link.href = '#';
      link.textContent = entities[parentId] ? entities[parentId].name : parentId;
      link.addEventListener('click', function (event) {
        event.preventDefault();                    // stop the "#" from jumping the page
        selectEntity(parentId);
      });
      parentText.append(link);
    });
  }

  // The key events are a list, so we make one <li> per event.
  // Same idea as above: fall back to the old "events_1848" field, or an empty list.
  const keyEvents = info.key_events || info.events_1848 || [];
  const eventsList = document.getElementById('info-key-events');
  eventsList.innerHTML = '';                       // clear the old list
  if (keyEvents.length === 0) {
    eventsList.innerHTML = '<li>—</li>';
  }
  for (const eventText of keyEvents) {
    const li = document.createElement('li');
    li.textContent = eventText;
    eventsList.appendChild(li);
  }
}


// ---------- 5. Selecting an entity (and all of its parts) ----------

// "parent" in entities.json can be written two ways:
//   "parent": "denmark"                             (one parent)
//   "parent": ["denmark", "german_confederation"]   (several parents)
// This function always gives back a list, so the rest of the code
// doesn't have to care which way it was written.
function getParents(id) {
  const parent = entities[id] ? entities[id].parent : null;
  if (!parent) {
    return [];                 // null or "" → no parents
  }
  if (Array.isArray(parent)) {
    return parent;             // already a list
  }
  return [parent];             // a single id → a list with one item
}

// Find every entity that has this id as one of its parents – and their parts too.
// Example: getParts('ottoman_empire') → ['principality_of_moldavia',
//          'principality_of_serbia', 'principality_of_wallachia']
function getParts(id) {
  let parts = [];
  for (const otherId in entities) {
    if (getParents(otherId).includes(id)) {
      parts.push(otherId);
      // A function calling itself is called "recursion": it finds parts of parts.
      parts = parts.concat(getParts(otherId));
    }
  }
  return parts;
}

// Put a shape back to its normal look.
// Each shape remembers which group (states, or an overlay) it belongs to in
// "shape.group", and each group knows its own normal style.
function resetLayerStyle(shape) {
  shape.group.resetStyle(shape);
}

// Highlight an entity plus all its parts, and show its info.
// This runs when you click a shape on the map AND when you click a "Part of" link.
function selectEntity(id) {
  // 1. Un-highlight whatever was selected before.
  for (const shape of selectedShapes) {
    resetLayerStyle(shape);
  }
  selectedShapes = [];

  // 2. Does this entity have its own overlay shape (like the German Confederation)?
  //    Overlay shapes are the ones whose group is NOT the states layer.
  const overlayShapes = allShapes.filter(function (shape) {
    return shape.feature.properties.id === id && shape.group !== statesLayer;
  });

  if (overlayShapes.length > 0) {
    // 3a. YES → switch the overlay on (if it's off) and highlight just the overlay.
    //     Leaflet ticks the checkbox in the corner by itself when a layer is added.
    for (const shape of overlayShapes) {
      if (!map.hasLayer(shape.group)) {
        shape.group.addTo(map);
      }
      shape.setStyle(shape.selectedStyle || selectedStyle);
      selectedShapes.push(shape);
    }
  } else {
    // 3b. NO → highlight the entity itself plus all its parts (e.g. Ottoman Empire
    //     + Wallachia, Moldavia, Serbia).
    const idsToSelect = [id].concat(getParts(id));
    for (const shape of allShapes) {
      // map.hasLayer(shape) skips overlays that are switched off.
      if (idsToSelect.includes(shape.feature.properties.id) && map.hasLayer(shape)) {
        shape.setStyle(shape.selectedStyle || selectedStyle);
        selectedShapes.push(shape);
      }
    }
  }

  // 4. Show the info panel.
  showInfo(id);
}


// Go back to the welcome panel and clear any highlighted shapes.
function showWelcome() {
  for (const shape of selectedShapes) {
    resetLayerStyle(shape);
  }
  selectedShapes = [];
  document.getElementById('info-content').hidden = true;
  document.getElementById('info-placeholder').hidden = false;
  document.getElementById('info-panel').scrollTop = 0;
}

// Make the "Where to start" buttons and the "Back to overview" button work.
// Each start button has a data-id (e.g. data-id="kingdom_of_france") saying which entity to open.
function setUpButtons() {
  const startButtons = document.querySelectorAll('.start-buttons button');
  for (const button of startButtons) {
    button.addEventListener('click', function () {
      selectEntity(button.dataset.id);
    });
  }
  document.getElementById('back-to-overview').addEventListener('click', showWelcome);
}


// ---------- 6. What happens for each individual shape ----------

// Leaflet calls this function once for every shape in a GeoJSON file.
// We use it for the states AND for clickable overlays like the German Confederation.
function onEachState(feature, layer) {
  const id = feature.properties.id;
  const name = entities[id] ? entities[id].name : feature.properties.name;

  // The little popup by the cursor when hovering. Change its text here,
  // or its look with .leaflet-tooltip in style.css.
  layer.bindTooltip(name, { sticky: true });

  // Listen for mouse events on this shape.
  layer.on({
    mouseover: function () {
      if (!selectedShapes.includes(layer)) {
        layer.setStyle(layer.hoverStyle || hoverStyle);  // a shape's own hover style if it has one
      }
    },
    mouseout: function () {
      if (!selectedShapes.includes(layer)) {
        resetLayerStyle(layer);          // back to its normal style
      }
    },
    click: function () {
      selectEntity(id);
    }
  });
}


// ---------- 7. Load the data files and draw the map ----------

// fetch() loads a file. It takes a moment, so we use async/await to wait for it.
async function loadMap() {
  // Load all three files at the same time and wait until they're all done.
  const [landResponse, geoResponse, entitiesResponse] = await Promise.all([
    fetch('data/land.geojson'),
    fetch('data/europe_1848.geojson'),
    fetch('data/entities.json')
  ]);
  const land = await landResponse.json();
  const geojson = await geoResponse.json();
  entities = await entitiesResponse.json();

  // First draw a plain land layer underneath everything. It shows land that
  // belonged to no state on our map (e.g. the Sahara), so it doesn't look like sea.
  // interactive: false means it ignores the mouse.
  L.geoJSON(land, {
    style: { fillColor: '#d6ccb4', fillOpacity: 1, stroke: false },
    interactive: false
  }).addTo(map);

  // Turn the GeoJSON into shapes on the map.
  statesLayer = L.geoJSON(geojson, {
    style: defaultStyle,
    onEachFeature: onEachState
  }).addTo(map);

  // Tell every state shape which group it belongs to, and add it to allShapes.
  statesLayer.eachLayer(function (shape) {
    shape.group = statesLayer;
    allShapes.push(shape);
  });

  await loadOverlays();

  // The buttons only work once the map and entities have loaded.
  setUpButtons();
}


// ---------- 8. Extra layers the user can switch on and off ----------

// Each overlay is a separate GeoJSON file drawn ON TOP of the states.
// To add another one later (e.g. revolutionary activity), add an entry here.
//
//   clickable: true  → the overlay acts like a state: hover, click, info panel.
//                      Its shape needs an "id" property that matches an entry in
//                      entities.json (german_confederation.geojson has
//                      "id": "german_confederation").
//   clickable: false → just a picture on top; clicks pass through to the states below.
const overlayFiles = [
  {
    label: 'German Confederation',
    file: 'data/german_confederation.geojson',
    clickable: true,
    style: {
      color: '#7a1f1f',      // border colour
      weight: 3,
      dashArray: '8 5',      // dashed border: 8px line, 5px gap
      fillColor: '#7a1f1f',
      fillOpacity: 0.25      // 0 = invisible, 1 = solid. 0.25 lets the member states show through.
    },
    hoverStyle:    { fillOpacity: 0.4 },   // a bit darker on hover
    selectedStyle: { fillOpacity: 0.55 }   // darker still when clicked
  }
];

async function loadOverlays() {
  const overlays = {};   // label → Leaflet layer, for the on/off control

  for (const overlay of overlayFiles) {
    const response = await fetch(overlay.file);
    const data = await response.json();

    const layer = L.geoJSON(data, {
      style: overlay.style,
      interactive: overlay.clickable,
      // Only clickable overlays get the hover/click behaviour from section 6.
      onEachFeature: overlay.clickable ? onEachState : undefined
    });

    // Same as for the states: each shape remembers its group and styles,
    // and clickable ones go into allShapes so selectEntity() can find them.
    layer.eachLayer(function (shape) {
      shape.group = layer;
      shape.hoverStyle = overlay.hoverStyle;
      shape.selectedStyle = overlay.selectedStyle;
      if (overlay.clickable) {
        allShapes.push(shape);
      }
    });

    overlays[overlay.label] = layer;
  }

  // The box of checkboxes in the top-right corner of the map.
  // null = we have no alternative base maps to choose between.
  L.control.layers(null, overlays, { collapsed: false }).addTo(map);
}

loadMap().catch(function (error) {
  // The most common cause: opening index.html by double-clicking it.
  // Browsers block fetch() for local files, so use a local server (e.g. VS Code's Live Server).
  console.error('Could not load the map data:', error);
  document.getElementById('info-placeholder').innerHTML =
    '<h2>Map data failed to load</h2><p>Open the site through a local server ' +
    '(for example VS Code\'s "Live Server" extension) instead of double-clicking index.html.</p>';
});
