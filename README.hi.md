<p align="center">
  <a href="README.ja.md">日本語</a> | <a href="README.zh.md">中文</a> | <a href="README.es.md">Español</a> | <a href="README.fr.md">Français</a> | <a href="README.md">English</a> | <a href="README.it.md">Italiano</a> | <a href="README.pt-BR.md">Português (BR)</a>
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

एक एनिमेटेड GLB को आठ ऑर्थोग्राफिक स्प्राइट दिशाओं में रूपांतरित करें। प्रत्येक फ्रेम में समान स्केल और पिवट बना रहता है, इसलिए कैमरे के घूमने पर भी किसी पात्र के पैर स्थिर रहते हैं।

![उदाहरण कार्गो केस के आठ दृश्य](docs/turnaround.png)

## इंस्टॉल करें

विंडोज, macOS या लिनक्स पर Node.js 22.12 या उसके बाद के संस्करण और npm का उपयोग करें। [GitHub रिलीज़](https://github.com/charter-worlds/glb-to-2p5d/releases/tag/v1.0.1) को सीधे इंस्टॉल करें।

```sh
npm install --global https://github.com/charter-worlds/glb-to-2p5d/releases/download/v1.0.1/glb-to-2p5d-1.0.1.tgz
glb-to-2p5d --version
```

## अपनी पहली शीट रूपांतरित करें

एम्बेडेड PNG या JPEG टेक्सचर के साथ एक स्व-निहित GLB चुनें। पहले मॉडल का निरीक्षण करें, फिर एक नया पैक लिखें।

```sh
glb-to-2p5d inspect model.glb
glb-to-2p5d bake model.glb --out sprites
```

सिलुएट की जांच करने के लिए `sprites/review.png` खोलें। अपने गेम में `sprites/lit.png` का उपयोग करें। मैनिफ़ेस्ट समय, अनुमानित अटैचमेंट पॉइंट और हैश रिकॉर्ड करता है। अल्बिडो, सामान्य, मास्क और गहराई वाली शीटें समान ग्रिड साझा करती हैं।

एक पूर्ण उदाहरण के लिए, स्रोत से निम्नलिखित कमांड चलाएं। डेमो अपने पूर्वावलोकन का पथ प्रिंट करता है।

```sh
npm ci
npm run demo
npm run verify
```

[हैंडबुक](https://charter-worlds.github.io/glb-to-2p5d/handbook/) एनीमेशन, फ्रेमिंग और गॉडोट के बारे में बताता है। [ऑफ़लाइन गाइड](docs/guide.md) में योजना प्रारूप और सामग्री सीमाएं शामिल हैं।

## खतरा मॉडल

विश्वसनीय स्थानीय संपत्तियों का उपयोग करें। कनवर्टर मॉडल और वैकल्पिक योजना को पढ़ता है, फिर इसके बगल में एक नई निर्देशिका और अस्थायी फ़ाइलें लिखता है। यह किसी मौजूदा गंतव्य को स्वीकार नहीं करता है। रूपांतरण टेलीमेट्री, क्रेडेंशियल्स या उन्नत अनुमतियों के बिना ऑफ़लाइन चलता है। बड़े दृश्यों से मेमोरी कम हो सकती है। फ़ाइल जांच सैंडबॉक्स प्रदान नहीं करती है।

## सहायता

वर्तमान 1.x श्रृंखला को [MIT लाइसेंस](LICENSE) के तहत बनाए रखा जाता है। संपत्ति अधिकार उनके मालिकों के पास रहते हैं। [सुरक्षा नीति](SECURITY.md) और [परिवर्तन लॉग](CHANGELOG.md) देखें।

<a href="https://mcp-tool-shop.github.io/">MCP Tool Shop</a> द्वारा निर्मित
