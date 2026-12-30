<p align="center">
  <a href="README.md">English</a> | <a href="README.ja.md">日本語</a> | <a href="README.zh.md">中文</a> | <a href="README.es.md">Español</a> | <a href="README.fr.md">Français</a> | <a href="README.hi.md">हिन्दी</a> | <a href="README.it.md">Italiano</a> | <a href="README.pt-BR.md">Português (BR)</a>
</p>

<p align="center">
  <img src="docs/mark.svg" width="120" alt="">
</p>

# glb-to-2p5d

<p align="center">
  <a href="https://github.com/charter-worlds/glb-to-2p5d/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/charter-worlds/glb-to-2p5d/actions/workflows/ci.yml/badge.svg"></a>
  <a href="https://charter-worlds.github.io/glb-to-2p5d/coverage/"><img alt="Line coverage" src="https://charter-worlds.github.io/glb-to-2p5d/coverage.svg"></a>
  <a href="LICENSE"><img alt="MIT" src="https://img.shields.io/badge/license-MIT-2e766d"></a>
  <a href="https://charter-worlds.github.io/glb-to-2p5d/"><img alt="Website" src="https://img.shields.io/badge/website-Charter_Worlds-234756"></a>
</p>

एक GLB को आठ ऑर्थोग्राफिक दृश्यों में रूपांतरित करें। एनीमेशन कार्य के लिए एक संपादन योग्य रिग रखें, जांचें कि प्रत्येक चित्र में एक वस्तु कहां दिखाई देती है, और समीक्षा किए गए शीट को अपने गेम में भेजें।

![उदाहरण कार्गो केस के आठ दृश्य](docs/turnaround.png)

## स्थापित करें

विंडोज, macOS या लिनक्स पर Node.js 22.12 या उसके बाद के संस्करण और npm का उपयोग करें। [GitHub रिलीज़](https://github.com/charter-worlds/glb-to-2p5d/releases/tag/v1.0.3) को सीधे स्थापित करें।

```sh
npm install --global https://github.com/charter-worlds/glb-to-2p5d/releases/download/v1.0.3/glb-to-2p5d-1.0.3.tgz
glb-to-2p5d --version
```

## अपनी पहली शीट रूपांतरित करें

एम्बेडेड PNG या JPEG टेक्सचर के साथ एक स्व-निहित GLB चुनें। पहले मॉडल का निरीक्षण करें, फिर एक नया पैक लिखें।

```sh
glb-to-2p5d inspect model.glb
glb-to-2p5d bake model.glb --out sprites
```

सिलुएट की जांच करने के लिए `sprites/review.png` खोलें। अपने गेम में `sprites/lit.png` का उपयोग करें। मैनिफ़ेस्ट समय, अनुमानित अटैचमेंट पॉइंट और हैश रिकॉर्ड करता है। अल्बिडो, सामान्य, मास्क और गहराई वाली शीट एक ही ग्रिड साझा करती हैं।

## एक गतिशील अटैचमेंट का अनुसरण करें

[इंटरैक्टिव केस](https://charter-worlds.github.io/glb-to-2p5d/poses/) आज़माएं या [उदाहरण](https://charter-worlds.github.io/glb-to-2p5d/case.tar.gz) को अनपैक करें और उदाहरण निर्देशिका के अंदर इन कमांड को चलाएं।

```sh
glb-to-2p5d bake case.glb --plan case-plan.json --keep-rig --out editable
glb-to-2p5d review editable --out preview
glb-to-2p5d deliver editable --out game
glb-to-2p5d verify game --runtime
```

`preview` → `index.html` खोलें। ढक्कन खुलने पर हैंडल का अनुसरण करें। कैमरे बदलें, चित्रों के माध्यम से आगे बढ़ें और स्प्राइट मोशन के लिए एक मुद्रा सहेजें। [हैंडबुक](https://charter-worlds.github.io/glb-to-2p5d/handbook/) बताता है कि किसी प्लेसमेंट को वापस रिग में कैसे लाया जाए। [ऑफ़लाइन गाइड](docs/guide.md) मोशन कर्व, हाथ से की गई सुधार, लाइब्रेरी और गॉडोट को कवर करता है।

## खतरा मॉडल

विश्वसनीय स्थानीय संपत्तियों का उपयोग करें। रूपांतरण आपूर्ति की गई फ़ाइलों को पढ़ता है और एक नई निर्देशिका में लिखता है। यह टेलीमेट्री, क्रेडेंशियल्स या उन्नत अनुमतियों के बिना ऑफ़लाइन चलता है। बड़े दृश्यों से मेमोरी खत्म हो सकती है। `--keep-rig` विकल्प संपूर्ण GLB को पैक में कॉपी करता है। संपादन योग्य पैक और कार्यशील लाइब्रेरी को निजी रखें। गेम फ़ाइलों के लिए `deliver` का उपयोग करें।

## सहायता

वर्तमान 1.x श्रृंखला को [MIT लाइसेंस](LICENSE) के तहत बनाए रखा जाता है। संपत्ति अधिकार उनके मालिकों के पास रहते हैं। [सुरक्षा नीति](SECURITY.md) और [परिवर्तन लॉग](CHANGELOG.md) देखें।

<a href="https://mcp-tool-shop.github.io/">MCP टूल शॉप</a> द्वारा निर्मित
