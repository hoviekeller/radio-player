var config = {
  "addon": {
    "homepage": function () {
      return chrome.runtime.getManifest().homepage_url;
    }
  },
  "resize": {
    "timeout": null,
    "method": function () {
      if (config.port.name === "win") {
        if (config.resize.timeout) window.clearTimeout(config.resize.timeout);
        config.resize.timeout = window.setTimeout(async function () {
          if (!config.features.get("remember-size")) return;
          const current = await chrome.windows.getCurrent();
          /*  */
          config.storage.write("interface.size", {
            "top": current.top,
            "left": current.left,
            "width": current.width,
            "height": current.height
          });
        }, 1000);
      }
    }
  },
  "app": {
    "start": function () {
      config.features.migrate();
      config.features.apply();
      config.media.wire();
      config.theme.wire();
      config.theme.apply();
      config.radio.load.database(function () {
        config.radio.render.flash(false);
        config.radio.render.countries();
        config.radio.render.stations(true, "open");
      });
    },
    "prefs": {
      set theme (val) {config.storage.write("theme", val)},
      set volume (val) {config.storage.write("volume", val)},
      set muted (val) {config.storage.write("muted", val)},
      set country (val) {config.storage.write("country-new", val)},
      set station (val) {config.storage.write("station-new", val)},
      set stationid (val) {config.storage.write("station-id", val)},
      get volume () {return config.storage.read("volume") !== undefined ? config.storage.read("volume") : 0.1},
      get muted () {return config.storage.read("muted") !== undefined ? config.storage.read("muted") : false},
      get theme () {return config.storage.read("theme") !== undefined ? config.storage.read("theme") : "auto"},
      get station () {return config.storage.read("station-new") !== undefined ? config.storage.read("station-new") : 0},
      get stationid () {return config.storage.read("station-id") !== undefined ? config.storage.read("station-id") : ''},
      get country () {return config.storage.read("country-new") !== undefined ? config.storage.read("country-new") : ''}
    }
  },
  "port": {
    "name": '',
    "connect": function () {
      config.port.name = "webapp";
      const context = document.documentElement.getAttribute("context");
      /*  */
      if (chrome.runtime) {
        if (chrome.runtime.connect) {
          if (context !== config.port.name) {
            if (document.location.search === "?tab") config.port.name = "tab";
            if (document.location.search === "?win") config.port.name = "win";
            /*  */
            chrome.runtime.connect({
              "name": config.port.name
            });
          }
        }
      }
      /*  */
      document.documentElement.setAttribute("context", config.port.name);
    }
  },
  "storage": {
    "local": {},
    "read": function (id) {
      return config.storage.local[id];
    },
    "load": function (callback) {
      chrome.storage.local.get(null, function (e) {
        config.storage.local = e;
        callback();
      });
    },
    "write": function (id, data) {
      if (id) {
        if (data !== '' && data !== null && data !== undefined) {
          let tmp = {};
          tmp[id] = data;
          config.storage.local[id] = data;
          chrome.storage.local.set(tmp, function () {});
        } else {
          delete config.storage.local[id];
          chrome.storage.local.remove(id, function () {});
        }
      }
    }
  },
  "search": {
    "timeout": null
  },
  "theme": {
    "media": null,
    "resolve": function () {
      if (config.app.prefs.theme !== "auto") return config.app.prefs.theme;
      return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    },
    "apply": function () {
      document.documentElement.setAttribute("theme", config.theme.resolve());
    },
    "wire": function () {
      if (config.theme.media) return;
      config.theme.media = window.matchMedia("(prefers-color-scheme: dark)");
      config.theme.media.addEventListener("change", function () {
        if (config.app.prefs.theme === "auto") config.theme.apply();
      });
    }
  },
  "features": {
    "defaults": {
      "search": true,
      "favorites": true,
      "mediasession": true,
      "recent": true,
      "copyurl": true,
      "autoplay-open": true,
      "autoplay-country": true,
      "retry": false,
      "remember-size": true,
      "recent-size": 10,
      "fav-sort": "added"
    },
    "migrate": function () {
      /*
        the single legacy "autoplay" toggle split into on-open and
        on-country-change - map the old value once, then retire the key
      */
      const stored = config.storage.read("settings");
      if (!stored || typeof stored !== "object") return;
      if (stored.autoplay !== undefined && stored["autoplay-open"] === undefined && stored["autoplay-country"] === undefined) {
        const settings = Object.assign({}, stored);
        settings["autoplay-open"] = stored.autoplay === true;
        settings["autoplay-country"] = stored.autoplay === true;
        delete settings.autoplay;
        config.storage.write("settings", settings);
      }
    },
    "get": function (key) {
      const stored = config.storage.read("settings");
      const merged = Object.assign({}, config.features.defaults, stored && typeof stored === "object" ? stored : {});
      return merged[key];
    },
    "set": function (key, value) {
      const stored = config.storage.read("settings");
      const settings = stored && typeof stored === "object" ? Object.assign({}, stored) : {};
      settings[key] = value;
      config.storage.write("settings", settings);
    },
    "apply": function () {
      const root = document.documentElement;
      root.setAttribute("data-search", config.features.get("search") ? "on" : "off");
      root.setAttribute("data-copyurl", config.features.get("copyurl") ? "on" : "off");
      root.setAttribute("data-star", config.features.get("favorites") ? "on" : "off");
    }
  },
  "favorites": {
    "list": function () {
      const list = config.storage.read("favorites");
      return Array.isArray(list) ? list : [];
    },
    "has": function (uuid) {
      return config.favorites.list().some(function (item) {return item.stationuuid === uuid});
    },
    "toggle": function (station) {
      const list = config.favorites.list();
      const index = list.findIndex(function (item) {return item.stationuuid === station.stationuuid});
      if (index !== -1) list.splice(index, 1);
      else list.unshift(Object.assign({}, station));
      config.storage.write("favorites", list);
    },
    "sync": function () {
      const star = document.querySelector(".footer .star");
      const station = config.radio.selected();
      const active = !!station && config.favorites.has(station.stationuuid);
      if (!station) star.setAttribute("disabled", "");
      else star.removeAttribute("disabled");
      if (active) star.setAttribute("data-on", "");
      else star.removeAttribute("data-on");
      star.title = active ? "Remove from favorites" : "Add to favorites";
      star.setAttribute("aria-label", star.title);
    }
  },
  "recent": {
    "list": function () {
      const list = config.storage.read("recent");
      return Array.isArray(list) ? list : [];
    },
    "add": function (station) {
      if (!config.features.get("recent")) return;
      if (!station.stationuuid) return;
      const max = config.features.get("recent-size") || 10;
      let list = config.recent.list().filter(function (item) {return item.stationuuid !== station.stationuuid});
      list.unshift(Object.assign({}, station));
      if (list.length > max) list = list.slice(0, max);
      config.storage.write("recent", list);
    }
  },
  "media": {
    "supported": function () {return navigator.mediaSession !== undefined},
    "wire": function () {
      if (!config.media.supported() || !config.features.get("mediasession")) return;
      const player = document.getElementById("player");
      navigator.mediaSession.setActionHandler("play", function () {player.play()});
      navigator.mediaSession.setActionHandler("pause", function () {player.pause()});
    },
    "clear": function () {
      if (!config.media.supported()) return;
      try {
        navigator.mediaSession.metadata = null;
        navigator.mediaSession.setActionHandler("play", null);
        navigator.mediaSession.setActionHandler("pause", null);
      } catch (e) {}
    },
    "update": function (station) {
      if (!config.media.supported() || !config.features.get("mediasession")) return;
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          "title": station.name || '',
          "artist": station.country || '',
          "album": "Radio Player",
          "artwork": station.favicon ? [{"src": station.favicon, "sizes": "any", "type": "image/png"}] : []
        });
      } catch (e) {}
    }
  },
  "sleep": {
    "timeout": null,
    "set": function (minutes) {
      if (config.sleep.timeout) window.clearTimeout(config.sleep.timeout);
      config.sleep.timeout = null;
      if (!minutes) return;
      config.sleep.timeout = window.setTimeout(function () {
        const player = document.getElementById("player");
        player.pause();
        config.sleep.timeout = null;
        document.getElementById("sleep-timer").value = "0";
        document.querySelector(".dummy").textContent = "Sleep timer done! playback stopped.";
      }, minutes * 60 * 1000);
    }
  },
  "copy": {
    "run": function () {
      const station = config.radio.selected();
      const url = station ? (station.url_resolved || station.url || '') : '';
      if (!url) return;
      const done = function () {
        const dummy = document.querySelector(".dummy");
        dummy.textContent = "Stream URL copied!";
        window.setTimeout(function () {
          if (dummy.textContent === "Stream URL copied!") dummy.textContent = '';
        }, 1500);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(done, function () {});
      } else {
        const textarea = document.createElement("textarea");
        textarea.setAttribute("value", url);
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand("copy");
        textarea.remove();
        done();
      }
    }
  },
  "settings": {
    "sync": function () {
      const favorites = document.getElementById("clear-favorites");
      const recent = document.getElementById("clear-recent");
      const size = document.getElementById("reset-size");
      if (favorites) favorites.disabled = !config.favorites.list().length;
      if (recent) recent.disabled = !config.recent.list().length;
      if (size) size.disabled = config.port.name !== "win";
    },
    "clear": {
      "favorites": function () {
        if (!config.favorites.list().length) return;
        const flag = window.confirm("Are you sure you want to remove all favorites?");
        if (!flag) return;
        config.storage.write("favorites", []);
        config.settings.sync();
        if (config.app.prefs.country === "__favorites__") config.radio.render.stations(true, "quiet");
      },
      "recent": function () {
        if (!config.recent.list().length) return;
        const flag = window.confirm("Are you sure you want to clear the recently played list?");
        if (!flag) return;
        config.storage.write("recent", []);
        config.settings.sync();
        if (config.app.prefs.country === "__recent__") config.radio.render.stations(true, "quiet");
      }
    }
  },
  "data": {
    "keys": ["favorites", "recent", "settings", "theme", "volume", "muted", "country-new", "station-id", "interface.context"],
    "build": function () {
      const data = {};
      config.data.keys.forEach(function (key) {
        const value = config.storage.read(key);
        if (value !== undefined) data[key] = value;
      });
      return {"app": "radio player", "format": 1, "data": data};
    },
    "export": function () {
      const text = JSON.stringify(config.data.build(), null, 2);
      const blob = new Blob([text], {"type": "application/json"});
      const link = document.createElement("a");
      const url = URL.createObjectURL(blob);
      link.setAttribute("href", url);
      link.setAttribute("download", "radio-player-data.json");
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(function () {URL.revokeObjectURL(url)}, 1000);
      document.querySelector(".dummy").textContent = "Data exported!";
    },
    "import": function (file) {
      const done = function (text) {
        let valid = false;
        const accept = function (key, value) {
          if (config.data.keys.indexOf(key) === -1) return false;
          if (key === "favorites" || key === "recent") return Array.isArray(value);
          if (key === "settings") return typeof value === "object" && value !== null && !Array.isArray(value);
          return true;
        };
        try {
          const parsed = JSON.parse(text);
          if (parsed && parsed.app === "radio player" && parsed.format === 1 && parsed.data && typeof parsed.data === "object") {
            Object.keys(parsed.data).forEach(function (key) {
              if (accept(key, parsed.data[key])) config.storage.write(key, parsed.data[key]);
            });
            valid = true;
          }
        } catch (e) {}
        if (valid) {
          document.querySelector(".dummy").textContent = "Data imported! reloading...";
          window.setTimeout(function () {document.location.reload()}, 800);
        } else {
          document.querySelector(".dummy").textContent = "This file is not a valid Radio Player data backup!";
        }
      };
      const reader = new FileReader();
      reader.onload = function () {done(reader.result)};
      reader.readAsText(file);
    }
  },
  "view": {
    "toggle": function () {
      const root = document.documentElement;
      const button = document.querySelector(".footer .options");
      const settings = root.getAttribute("data-view") === "settings";
      if (settings) {
        root.removeAttribute("data-view");
        button.title = "Settings";
      } else {
        root.setAttribute("data-view", "settings");
        button.title = "Back";
        config.view.render();
      }
      button.setAttribute("aria-label", button.title);
    },
    "render": function () {
      const steps = [0.1, 0.25, 0.5, 0.75, 1];
      const volume = config.app.prefs.volume;
      const closest = steps.reduce(function (a, b) {return Math.abs(b - volume) < Math.abs(a - volume) ? b : a});
      document.getElementById("feature-search").checked = config.features.get("search") === true;
      document.getElementById("feature-favorites").checked = config.features.get("favorites") === true;
      document.getElementById("feature-mediasession").checked = config.features.get("mediasession") === true;
      document.getElementById("feature-recent").checked = config.features.get("recent") === true;
      document.getElementById("feature-copyurl").checked = config.features.get("copyurl") === true;
      document.getElementById("feature-autoplay-open").checked = config.features.get("autoplay-open") === true;
      document.getElementById("feature-autoplay-country").checked = config.features.get("autoplay-country") === true;
      document.getElementById("feature-retry").checked = config.features.get("retry") === true;
      document.getElementById("remember-size").checked = config.features.get("remember-size") === true;
      document.getElementById("volume-default").value = String(closest);
      document.getElementById("sleep-timer").value = "0";
      document.getElementById("theme-mode").value = config.app.prefs.theme;
      document.getElementById("open-in").value = config.storage.read("interface.context") || "win";
      document.getElementById("recent-size").value = String(config.features.get("recent-size") || 10);
      document.getElementById("fav-sort").value = config.features.get("fav-sort") || "added";
      config.settings.sync();
    },
    "resync": function () {
      const context = config.app.prefs.country;
      const favorites = context === "__favorites__" && !config.features.get("favorites");
      const recent = context === "__recent__" && !config.features.get("recent");
      if (favorites || recent) {
        config.app.prefs.country = config.radio.countries[0] || '';
        config.app.prefs.stationid = '';
      }
      config.radio.render.countries();
      config.radio.render.stations(true, "quiet");
    }
  },
  "load": function () {
    const player = document.getElementById("player");
    const stations = document.getElementById("stations");
    const countries = document.getElementById("countries");
    const search = document.getElementById("search");
    /*  */
    const reset = document.querySelector(".reset");
    const theme = document.querySelector(".theme");
    const reload = document.querySelector(".reload");
    const support = document.querySelector(".support");
    const donation = document.querySelector(".donation");
    const options = document.querySelector(".footer .options");
    const star = document.querySelector(".footer .star");
    const copy = document.querySelector(".footer .copy");
    const resetbutton = document.getElementById("resetbutton");
    const volumeselect = document.getElementById("volume-default");
    const sleepselect = document.getElementById("sleep-timer");
    const themeselect = document.getElementById("theme-mode");
    const openselect = document.getElementById("open-in");
    const remembersize = document.getElementById("remember-size");
    const resetsize = document.getElementById("reset-size");
    const recentsize = document.getElementById("recent-size");
    const favsort = document.getElementById("fav-sort");
    const clearfavorites = document.getElementById("clear-favorites");
    const clearrecent = document.getElementById("clear-recent");
    const exportdata = document.getElementById("export-data");
    const importdata = document.getElementById("import-data");
    const importfile = document.getElementById("import-file");
    /*  */
    const toggles = [
      ["feature-search", "search"],
      ["feature-favorites", "favorites"],
      ["feature-mediasession", "mediasession"],
      ["feature-recent", "recent"],
      ["feature-copyurl", "copyurl"],
      ["feature-autoplay-open", "autoplay-open"],
      ["feature-autoplay-country", "autoplay-country"],
      ["feature-retry", "retry"],
      ["remember-size", "remember-size"]
    ];
    /*  */
    reload.addEventListener("click", function () {
      document.location.reload();
    });
    /*  */
    stations.addEventListener("change", function (e) {
      const option = e.target[e.target.selectedIndex];
      config.radio.playing = option.value;
      config.app.prefs.stationid = option.value;
      config.radio.render.stations(false, "force");
    });
    /*  */
    player.addEventListener("volumechange", function (e) {
      config.app.prefs.muted = e.target.muted;
      config.app.prefs.volume = e.target.volume;
    });
    /*  */
    countries.addEventListener("change", function (e) {
      /*
        an empty value means the select has no valid selection (stale or
        cleared state, e.g. a failed value assignment) - ignore the event
      */
      if (!e.target.value) return;
      config.radio.term = '';
      search.value = '';
      config.app.prefs.stationid = '';
      config.app.prefs.country = e.target.value;
      config.radio.render.stations(true, "country");
    });
    /*  */
    search.addEventListener("input", function () {
      if (config.search.timeout) window.clearTimeout(config.search.timeout);
      config.search.timeout = window.setTimeout(function () {
        config.radio.term = search.value.trim().toLowerCase();
        config.radio.render.stations(true, "quiet");
      }, 250);
    });
    /*  */
    options.addEventListener("click", function () {
      config.view.toggle();
    });
    /*  */
    star.addEventListener("click", function () {
      const station = config.radio.selected();
      if (!station) return;
      config.favorites.toggle(station);
      config.favorites.sync();
      /*  */
      if (config.app.prefs.country === "__favorites__") {
        config.radio.render.stations(true, "quiet");
      }
    });
    /*  */
    copy.addEventListener("click", function () {
      config.copy.run();
    });
    /*  */
    toggles.forEach(function (pair) {
      const input = document.getElementById(pair[0]);
      input.addEventListener("change", function () {
        config.features.set(pair[1], input.checked);
        config.features.apply();
        if (pair[1] === "mediasession") {
          if (input.checked) config.media.wire();
          else config.media.clear();
        }
        if (pair[1] === "search" && !input.checked) {
          config.radio.term = '';
          search.value = '';
          config.radio.render.stations(true, "quiet");
        }
        if (pair[1] === "favorites" || pair[1] === "recent") config.view.resync();
      });
    });
    /*  */
    volumeselect.addEventListener("change", function () {
      const value = parseFloat(volumeselect.value) || 0.1;
      config.app.prefs.volume = value;
      player.volume = value;
    });
    /*  */
    sleepselect.addEventListener("change", function () {
      config.sleep.set(parseInt(sleepselect.value) || 0);
    });
    /*  */
    themeselect.addEventListener("change", function () {
      config.app.prefs.theme = themeselect.value;
      config.theme.apply();
    });
    /*  */
    openselect.addEventListener("change", function () {
      config.storage.write("interface.context", openselect.value);
    });
    /*  */
    remembersize.addEventListener("change", function () {
      if (!remembersize.checked) config.storage.write("interface.size", '');
    });
    /*  */
    resetsize.addEventListener("click", function () {
      config.storage.write("interface.size", '');
      document.querySelector(".dummy").textContent = "Window size reset! takes effect on next open.";
    });
    /*  */
    recentsize.addEventListener("change", function () {
      const size = parseInt(recentsize.value) || 10;
      config.features.set("recent-size", size);
      const list = config.recent.list();
      if (list.length > size) config.storage.write("recent", list.slice(0, size));
      if (config.app.prefs.country === "__recent__") config.radio.render.stations(true, "quiet");
    });
    /*  */
    favsort.addEventListener("change", function () {
      config.features.set("fav-sort", favsort.value);
      if (config.app.prefs.country === "__favorites__") config.radio.render.stations(true, "quiet");
    });
    /*  */
    clearfavorites.addEventListener("click", function () {
      config.settings.clear.favorites();
    });
    /*  */
    clearrecent.addEventListener("click", function () {
      config.settings.clear.recent();
    });
    /*  */
    exportdata.addEventListener("click", function () {
      config.data.export();
    });
    /*  */
    importdata.addEventListener("click", function () {
      const flag = window.confirm("Importing a backup will replace your favorites, recently played and preferences. Continue?");
      if (flag) importfile.click();
    });
    /*  */
    importfile.addEventListener("change", function () {
      const file = importfile.files[0];
      importfile.value = '';
      if (file) config.data.import(file);
    });
    /*  */
    resetbutton.addEventListener("click", function () {
      reset.click();
    });
    /*  */
    window.addEventListener("keydown", function (e) {
      if (e.key !== "Enter" && e.key !== " ") return;
      const target = e.target;
      if (target && target.getAttribute && target.getAttribute("role") === "button") {
        e.preventDefault();
        target.click();
      }
    });
    /*  */
    support.addEventListener("click", function () {
      if (config.port.name !== "webapp") {
        const url = config.addon.homepage();
        chrome.tabs.create({"url": url, "active": true});
      }
    }, false);
    /*  */
    donation.addEventListener("click", function () {
      if (config.port.name !== "webapp") {
        const url = config.addon.homepage() + "?reason=support";
        chrome.tabs.create({"url": url, "active": true});
      }
    }, false);
    /*  */
    theme.addEventListener("click", function () {
      let attribute = document.documentElement.getAttribute("theme");
      attribute = attribute === "dark" ? "light" : "dark";
      /*  */
      document.documentElement.setAttribute("theme", attribute);
      config.app.prefs.theme = attribute;
    }, false);
    /*  */
    reset.addEventListener("click", function () {
      const flag = window.confirm("Are you sure you want to reset the app to factory settings?\n\nThis will also remove your favorites and recently played list.");
      if (flag) {
        /*
          factory reset clears everything including favorites and recent -
          the export button in the data section is the backup path
        */
        chrome.storage.local.remove(["theme", "volume", "muted", "country-new", "station-new", "station-id", "favorites", "recent", "interface.size", "interface.context", "settings"], function () {
          config.storage.local = {};
          window.setTimeout(function () {document.location.reload()}, 300);
        });
      }
    });
    /*  */
    config.storage.load(config.app.start);
    window.removeEventListener("load", config.load, false);
  },
  "radio": {
    "countries": [],
    "cache": {},
    "current": null,
    "view": [],
    "term": '',
    "playing": '',
    "loaded": '',
    "retried": false,
    "filter": function (channel, term) {
      if (!term) return channel;
      return channel.filter(function (item) {
        const haystack = (item.name || '') + ' ' + (item.tags || '') + ' ' + (item.language || '');
        return haystack.toLowerCase().indexOf(term) !== -1;
      });
    },
    "selected": function () {
      const stations = document.getElementById("stations");
      const view = config.radio.view || [];
      const index = view.findIndex(function (item) {return item.stationuuid === stations.value;});
      return index === -1 ? null : view[index];
    },
    "load": {
      "database": function (callback) {
        config.radio.render.flash(true);
        config.radio.load.countries(callback);
      },
      "channel": function (country, callback) {
        const cache = config.radio.cache[country];
        if (cache) {
          callback(cache);
          return;
        }
        /*  */
        fetch("stations/" + country + ".json").then(function (res) {
          if (!res.ok) throw new Error("HTTP " + res.status);
          return res.json();
        }).then(function (channel) {
          config.radio.cache[country] = channel;
          callback(channel);
        }).catch(function () {
          config.radio.render.flash(false);
          document.querySelector(".dummy").textContent = "Could not load stations for this country! please try another one.";
        });
      },
      "source": function (context, callback) {
        if (context === "__favorites__") {
          const list = config.favorites.list().slice();
          if (config.features.get("fav-sort") === "name") {
            list.sort(function (a, b) {return (a.name || '').localeCompare(b.name || '')});
          }
          callback(list);
          return;
        }
        if (context === "__recent__") {
          callback(config.recent.list());
          return;
        }
        config.radio.load.channel(context, callback);
      },
      "countries": function (callback) {
        fetch("stations/countries.json").then(function (res) {
          if (!res.ok) throw new Error("HTTP " + res.status);
          return res.json();
        }).then(function (list) {
          config.radio.countries = list;
          callback(list.length);
        }).catch(function () {
          config.radio.render.flash(false);
          document.querySelector(".dummy").textContent = "Could not load the country list! please reload the app.";
        });
      },
      "player": function (index) {
        const station = (config.radio.view || [])[index];
        const player = document.getElementById("player");
        if (!station || !player) return;
        const url = station.url_resolved || station.url || '';
        if (!url) {
          player.disabled = true;
          document.querySelector(".dummy").textContent = "This station has no playable stream! please try another one.";
          return;
        }
        /*  */
        /*
          same station already loaded - resume when paused (sleep timer or
          media pause), otherwise leave it alone to avoid a double load
        */
        if (config.radio.loaded === station.stationuuid && player.src) {
          if (player.paused) player.play().catch(function () {});
          return;
        }
        config.radio.playing = station.stationuuid;
        config.radio.retried = false;
        config.recent.add(station);
        config.media.update(station);
        /*  */
        player.disabled = true;
        config.radio.render.flash(true);
        /*  */
        player.onplaying = function () {
          config.radio.render.flash(false);
          player.disabled = false;
        };
        /*  */
        player.onloadedmetadata = function () {
          player.muted = config.app.prefs.muted;
          player.volume = config.app.prefs.volume;
        };
        /*  */
        player.onerror = function () {
          if (config.features.get("retry") && !config.radio.retried) {
            config.radio.retried = true;
            config.radio.render.flash(true);
            window.setTimeout(function () {player.load()}, 800);
            return;
          }
          config.radio.render.flash(false);
          player.disabled = true;
          /*  */
          document.querySelector(".dummy").textContent = "An error has occurred! please try a different channel.";
        };
        /*  */
        window.setTimeout(function () {
          player.muted = config.app.prefs.muted;
          player.volume = config.app.prefs.volume;
          player.src = url;
          config.radio.loaded = station.stationuuid;
        }, 500);
      }
    },
    "render": {
      "timeout": null,
      "dummy": {
        "option": function (parent, txt) {
          var option = document.createElement("option");
          option.textContent = ' ' + txt;
          option.disabled = true;
          parent.appendChild(option);
          /*  */
          var option = document.createElement("option");
          option.textContent = '';
          option.disabled = true;
          parent.appendChild(option);
        }
      },
      "countries": function () {
        const countries = document.getElementById("countries");
        countries.textContent = '';
        /*  */
        config.radio.countries.sort();
        config.radio.render.dummy.option(countries, "Choose a desired country");
        if (config.features.get("favorites")) {
          const favorite = document.createElement("option");
          favorite.value = "__favorites__";
          favorite.textContent = "Favorites";
          countries.appendChild(favorite);
        }
        if (config.features.get("recent")) {
          const entry = document.createElement("option");
          entry.value = "__recent__";
          entry.textContent = "Recently played";
          countries.appendChild(entry);
        }
        /*
          the pseudo entries are not countries - a disabled divider line
          separates them from the real country list below; it only exists
          while at least one pseudo entry is shown
        */
        if (config.features.get("favorites") || config.features.get("recent")) {
          const divider = document.createElement("option");
          divider.value = '';
          divider.textContent = "──────────────────────────";
          divider.disabled = true;
          countries.appendChild(divider);
        }
        for (let i = 0; i < config.radio.countries.length; i++) {
          const option = document.createElement("option");
          option.textContent = config.radio.countries[i];
          option.value = config.radio.countries[i];
          countries.appendChild(option);
        }
        /*  */
        if (config.app.prefs.country) {
          countries.value = config.app.prefs.country;
        } else {
          countries.selectedIndex = 0;
        }
        /*
          a stored country that no longer exists in the data (renamed or
          dropped in a rebuild) leaves the select with no selection - park on
          the prompt like a first install instead of picking a country for
          the user
        */
        if (countries.selectedIndex === -1) {
          config.app.prefs.country = '';
          countries.selectedIndex = 0;
        }
      },
      "flash": function (flag) {
        const dummy = document.querySelector(".dummy");
        const border = document.querySelector(".image");
        if (config.radio.render.timeout) window.clearTimeout(config.radio.render.timeout);
        /*  */
        if (flag) {
          config.radio.render.timeout = window.setTimeout(function () {
            const color = border ? (border.style.borderColor.indexOf("0.1") !== -1 ? "0.2" : "0.1") : '0';
            const count = function () {return (dummy.textContent.match(/\./g) || []).length};
            const dots = count() === 0 ? "." : (count() === 1 ? ".." : (count() === 2 ? "..." : ''));
            if (border) border.style.borderColor = "rgba(0,0,0," + color + ")";
            dummy.textContent = "Loading, please wait" + dots;
            config.radio.render.flash(flag);
          }, 500);
        } else {
          dummy.textContent = '';
          if (border) border.style.borderColor = "rgba(0,0,0,0.1)";
        }
      },
      "stations": function (build, mode) {
        const context = config.app.prefs.country;
        if (!context) {
          /*
            no country chosen yet (first install, or a cleared state) - show
            only the prompt row instead of leaving the select empty
          */
          const stations = document.getElementById("stations");
          stations.textContent = '';
          config.radio.render.dummy.option(stations, "Choose a desired station");
          stations.selectedIndex = 0;
          document.querySelector(".count .channel").textContent = "0";
          config.radio.render.info(-1);
          config.favorites.sync();
          return;
        }
        config.radio.load.source(context, function (channel) {
          const stations = document.getElementById("stations");
          const count = document.querySelector(".count .channel");
          let autoplay = false;
          if (mode === "force") autoplay = true;
          else if (mode === "open") autoplay = config.features.get("autoplay-open");
          else if (mode === "country") autoplay = config.features.get("autoplay-country");
          config.radio.current = channel;
          config.radio.view = config.radio.filter(channel, config.radio.term);
          /*  */
          if (build) {
            let header = "Choose a desired station";
            if (config.radio.term) header = "No matching stations";
            else if (!config.radio.view.length && context === "__favorites__") header = "No favorites yet";
            else if (!config.radio.view.length && context === "__recent__") header = "Nothing played yet";
            stations.textContent = '';
            config.radio.render.dummy.option(stations, header);
            config.radio.view.forEach(function (item) {
              const option = document.createElement("option");
              option.value = item.stationuuid || '';
              option.textContent = item.name;
              stations.appendChild(option);
            });
          }
          /*  */
          let index = -1;
          const candidates = [];
          if (config.radio.playing) candidates.push(config.radio.playing);
          if (config.app.prefs.stationid) candidates.push(config.app.prefs.stationid);
          for (let i = 0; i < candidates.length; i++) {
            const found = config.radio.view.findIndex(function (item) {return item.stationuuid === candidates[i]});
            if (found !== -1) {
              index = found;
              break;
            }
          }
          /*  */
          if (index === -1 && !config.radio.term && context.indexOf("__") !== 0) {
            /* legacy fallback: the old key stored the select position (dummy option
               included), so stored value N pointed at channel[N - 1]; it is only
               reachable while no station-id exists on disk yet, and the id write
               below retires it after this first render */
            const hasid = config.storage.read("station-id") !== undefined;
            const legacy = config.app.prefs.station;
            if (!hasid && legacy > 0 && legacy <= channel.length) index = legacy - 1;
          }
          /*  */
          /*
            nothing saved to restore (first install, or a ghost id) - leave
            the list on its prompt header like the original app: no
            auto-pick, no autoplay, no station-id write
          */
          if (index === -1 && mode === "open" && config.radio.view.length) {
            stations.selectedIndex = 0;
            count.textContent = channel.length;
            config.radio.render.info(-1);
            config.favorites.sync();
            return;
          }
          /*  */
          if (index === -1) index = 0;
          /*  */
          if (!config.radio.view.length) {
            stations.selectedIndex = 0;
            count.textContent = "0 / " + channel.length;
            config.radio.render.info(-1);
            config.favorites.sync();
            return;
          }
          /*  */
          const station = config.radio.view[index];
          const offset = stations.options.length - config.radio.view.length;
          stations.selectedIndex = offset + index;
          /*
            persist the highlighted station only on real renders - quiet
            renders (search typing, toggles, list updates) filter the view and
            would overwrite the saved id with whatever landed on top
          */
          if (mode !== "quiet" && station.stationuuid) {
            config.app.prefs.stationid = station.stationuuid;
          }
          count.textContent = config.radio.term ? config.radio.view.length + " / " + channel.length : channel.length;
          config.radio.render.info(index);
          config.favorites.sync();
          if (autoplay) config.radio.load.player(index);
        });
      },
      "info": function (index) {
        const info = document.querySelector(".info");
        const image = document.querySelector(".image");
        const img = image.querySelector("div").querySelector("img");
        const svg = image.querySelector("div").querySelector("svg");
        info.textContent = '';
        /*  */
        const station = (config.radio.view || [])[index];
        if (!station) {
          img.style.display = "none";
          svg.style.display = "block";
          return;
        }
        /*  */
        const rows = [
          ["country", station.country],
          ["state", station.state],
          ["language", station.language],
          ["codec", station.codec],
          ["bitrate", station.bitrate ? station.bitrate + " kbps" : ''],
          ["votes", station.votes],
          ["tags", station.tags]
        ];
        rows.forEach(function (row) {
          const name = row[0];
          const value = row[1];
          if (value === undefined || value === null || value === '') return;
          const tr = document.createElement("tr");
          const tdname = document.createElement("td");
          const tdvalue = document.createElement("td");
          /*  */
          tdname.setAttribute("type", "name");
          tdname.textContent = name;
          tdvalue.setAttribute("type", "value");
          tdvalue.setAttribute("class", "channel-" + name);
          tdvalue.textContent = value;
          /*  */
          tr.appendChild(tdname);
          tr.appendChild(tdvalue);
          info.appendChild(tr);
        });
        /*  */
        if (station.homepage) {
          const tr = document.createElement("tr");
          const tdname = document.createElement("td");
          const tdvalue = document.createElement("td");
          const link = document.createElement("a");
          /*  */
          tdname.setAttribute("type", "name");
          tdname.textContent = "homepage";
          tdvalue.setAttribute("type", "value");
          tdvalue.setAttribute("class", "channel-homepage");
          link.setAttribute("href", station.homepage);
          link.setAttribute("target", "_blank");
          link.setAttribute("rel", "noreferrer noopener");
          link.textContent = station.homepage;
          /*  */
          tdvalue.appendChild(link);
          tr.appendChild(tdname);
          tr.appendChild(tdvalue);
          info.appendChild(tr);
        }
        /*  */
        img.style.display = "none";
        svg.style.display = "block";
        /*  */
        if (station.favicon) {
          img.onload = function () {
            svg.style.display = "none";
            img.style.display = "block";
          };
          img.onerror = function () {
            img.style.display = "none";
            svg.style.display = "block";
          };
          img.src = station.favicon;
        }
      }
    }
  }
};

config.port.connect();

window.addEventListener("load", config.load, false);
window.addEventListener("resize", config.resize.method, false);
