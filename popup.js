let isScrolling = false;
let links = new Set();
let linkObjects = []; // 存储完整的链接对象
let seenIds = { video: new Set(), photo: new Set() }; // 按类型存储已见过的ID

const startBtn = document.getElementById('startBtn');
const stopBtn = document.getElementById('stopBtn');
const clearBtn = document.getElementById('clearBtn');
const copyAllBtn = document.getElementById('copyAllBtn');
const copyVideoBtn = document.getElementById('copyVideoBtn');
const copyPhotoBtn = document.getElementById('copyPhotoBtn');
const status = document.getElementById('status');
const linksContainer = document.getElementById('linksContainer');

// 开始滚动
startBtn.addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  
  chrome.scripting.executeScript({
    target: { tabId: tab.id },
    function: startAutoScroll
  });
  
  isScrolling = true;
  startBtn.disabled = true;
  stopBtn.disabled = false;
  status.textContent = '正在滚动并提取链接...';
  
  // 开始定期获取链接
  startLinkExtraction(tab.id);
});

// 停止滚动
stopBtn.addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  
  chrome.scripting.executeScript({
    target: { tabId: tab.id },
    function: stopAutoScroll
  });
  
  isScrolling = false;
  startBtn.disabled = false;
  stopBtn.disabled = true;
  status.textContent = `已停止，共 ${linkObjects.length} 个链接 (视频: ${seenIds.video.size}, 图片: ${seenIds.photo.size})`;
});

// 清空列表
clearBtn.addEventListener('click', () => {
  links.clear();
  linkObjects = [];
  seenIds = { video: new Set(), photo: new Set() };
  updateLinksDisplay();
  updateCopyButtons();
  status.textContent = '列表已清空';
});

// 复制全部链接
copyAllBtn.addEventListener('click', () => {
  copyLinks(linkObjects, copyAllBtn, '全部链接');
});

// 仅复制视频链接
copyVideoBtn.addEventListener('click', () => {
  const videoLinks = linkObjects.filter(link => link.type === 'video');
  copyLinks(videoLinks, copyVideoBtn, '视频链接');
});

// 仅复制图片链接
copyPhotoBtn.addEventListener('click', () => {
  const photoLinks = linkObjects.filter(link => link.type === 'photo');
  copyLinks(photoLinks, copyPhotoBtn, '图片链接');
});

// 复制链接的通用函数
function copyLinks(linksArray, button, type) {
  if (linksArray.length === 0) {
    status.textContent = `没有${type}可复制`;
    return;
  }
  
  const text = linksArray.map(link => link.url).join('\n');
  navigator.clipboard.writeText(text).then(() => {
    const originalText = button.textContent;
    button.classList.add('copy-success');
    button.textContent = `✓ 已复制${linksArray.length}个`;
    status.textContent = `已复制${linksArray.length}个${type}到剪贴板`;
    
    setTimeout(() => {
      button.classList.remove('copy-success');
      button.textContent = originalText;
    }, 2000);
  }).catch(err => {
    status.textContent = '复制失败: ' + err.message;
  });
}

// 更新复制按钮状态
function updateCopyButtons() {
  const hasLinks = linkObjects.length > 0;
  const hasVideo = linkObjects.some(link => link.type === 'video');
  const hasPhoto = linkObjects.some(link => link.type === 'photo');
  
  copyAllBtn.disabled = !hasLinks;
  copyVideoBtn.disabled = !hasVideo;
  copyPhotoBtn.disabled = !hasPhoto;
}

// 定期提取链接
function startLinkExtraction(tabId) {
  const interval = setInterval(async () => {
    if (!isScrolling) {
      clearInterval(interval);
      return;
    }
    
    const results = await chrome.scripting.executeScript({
      target: { tabId },
      function: extractTikTokLinks
    });
    
    if (results && results[0] && results[0].result) {
      const newLinks = results[0].result;
      let addedCount = 0;
      
      newLinks.forEach(link => {
        // 使用ID进行去重，比URL更可靠
        if (link.id && !seenIds[link.type].has(link.id)) {
          seenIds[link.type].add(link.id);
          links.add(link.url);
          linkObjects.push(link);
          addLinkToDisplay(link);
          addedCount++;
        }
      });
      
      if (addedCount > 0) {
        updateCopyButtons();
      }
      
      status.textContent = `正在滚动... 已提取 ${linkObjects.length} 个链接 (视频: ${seenIds.video.size}, 图片: ${seenIds.photo.size})`;
    }
  }, 1000);
}

// 添加链接到显示列表
function addLinkToDisplay(link) {
  const empty = linksContainer.querySelector('.empty');
  if (empty) {
    linksContainer.innerHTML = '';
  }
  
  const linkItem = document.createElement('div');
  linkItem.className = 'link-item';
  
  const typeSpan = document.createElement('span');
  typeSpan.className = `link-type ${link.type}`;
  typeSpan.textContent = link.type === 'video' ? '[视频]' : '[图片]';
  
  const urlSpan = document.createElement('span');
  urlSpan.className = 'link-url';
  urlSpan.textContent = link.url;
  
  const copyBtn = document.createElement('button');
  copyBtn.className = 'copy-btn';
  copyBtn.textContent = '复制';
  copyBtn.addEventListener('click', () => {
    navigator.clipboard.writeText(link.url).then(() => {
      copyBtn.textContent = '已复制';
      setTimeout(() => {
        copyBtn.textContent = '复制';
      }, 1000);
    });
  });
  
  linkItem.appendChild(typeSpan);
  linkItem.appendChild(urlSpan);
  linkItem.appendChild(copyBtn);
  linksContainer.appendChild(linkItem);
}

// 更新链接显示
function updateLinksDisplay() {
  if (links.size === 0) {
    linksContainer.innerHTML = '<div class="empty">暂无提取的链接</div>';
  }
}

// 注入到页面中的函数：开始自动滚动
function startAutoScroll() {
  if (window.autoScrollInterval) {
    clearInterval(window.autoScrollInterval);
  }
  
  window.autoScrollInterval = setInterval(() => {
    window.scrollBy(0, 300);
  }, 500);
}

// 注入到页面中的函数：停止自动滚动
function stopAutoScroll() {
  if (window.autoScrollInterval) {
    clearInterval(window.autoScrollInterval);
    window.autoScrollInterval = null;
  }
}

// 注入到页面中的函数：提取TikTok链接
function extractTikTokLinks() {
  const links = [];
  const seenUrls = new Set();
  
  // 规范化URL - 移除查询参数和哈希
  function normalizeUrl(url) {
    try {
      const urlObj = new URL(url);
      // 只保留协议、域名和路径，移除查询参数和哈希
      return urlObj.origin + urlObj.pathname;
    } catch (e) {
      return url;
    }
  }
  
  // 提取ID用于更精确的去重
  function extractId(url, type) {
    const match = url.match(new RegExp(`${type}/(\\d+)`));
    return match ? match[1] : null;
  }
  
  // 查找所有链接
  const allLinks = document.querySelectorAll('a[href*="tiktok.com"]');
  const seenIds = { video: new Set(), photo: new Set() };
  
  allLinks.forEach(link => {
    const href = link.href;
    
    // 匹配video链接
    if (href.match(/tiktok\.com\/@[^\/]+\/video\/\d+/) || href.match(/tiktok\.com\/.*\/video\/\d+/)) {
      const videoId = extractId(href, 'video');
      if (videoId && !seenIds.video.has(videoId)) {
        seenIds.video.add(videoId);
        const normalizedUrl = normalizeUrl(href);
        if (!seenUrls.has(normalizedUrl)) {
          seenUrls.add(normalizedUrl);
          links.push({ url: normalizedUrl, type: 'video', id: videoId });
        }
      }
    }
    // 匹配photo链接
    else if (href.match(/tiktok\.com\/@[^\/]+\/photo\/\d+/) || href.match(/tiktok\.com\/.*\/photo\/\d+/)) {
      const photoId = extractId(href, 'photo');
      if (photoId && !seenIds.photo.has(photoId)) {
        seenIds.photo.add(photoId);
        const normalizedUrl = normalizeUrl(href);
        if (!seenUrls.has(normalizedUrl)) {
          seenUrls.add(normalizedUrl);
          links.push({ url: normalizedUrl, type: 'photo', id: photoId });
        }
      }
    }
  });
  
  return links;
}
