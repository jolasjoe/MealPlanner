<?xml version="1.0" encoding="UTF-8"?>
<xsl:stylesheet version="1.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform">
    <xsl:output method="html" indent="yes"/>

    <xsl:template match="/">
        <html>
            <head>
                <title>South Indian Meal Planner - Weekly Plan</title>
                <style>
                    :root {
                        --primary: #2e7d32;
                        --secondary: #fbc02d;
                        --bg: #f5f5f5;
                        --card-bg: #ffffff;
                        --text: #333;
                        --accent: #d84315;
                    }
                    body { 
                        font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; 
                        margin: 0; 
                        padding: 20px; 
                        background-color: var(--bg);
                        color: var(--text);
                    }
                    header {
                        background-color: var(--primary);
                        color: white;
                        padding: 20px;
                        border-radius: 8px;
                        margin-bottom: 30px;
                        box-shadow: 0 4px 6px rgba(0,0,0,0.1);
                        text-align: center;
                    }
                    .plan-container {
                        display: grid;
                        grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
                        gap: 20px;
                    }
                    .day-card { 
                        background-color: var(--card-bg);
                        border-radius: 12px;
                        box-shadow: 0 2px 4px rgba(0,0,0,0.05);
                        overflow: hidden;
                        border-top: 5px solid var(--secondary);
                    }
                    .day-header { 
                        background-color: #fffde7; 
                        padding: 15px; 
                        font-weight: bold; 
                        font-size: 1.2em;
                        border-bottom: 1px solid #eee;
                        display: flex;
                        justify-content: space-between;
                        align-items: center;
                    }
                    .meal-list { padding: 0; list-style: none; margin: 0; }
                    .meal-item { 
                        padding: 15px;
                        border-bottom: 1px solid #f0f0f0;
                    }
                    .meal-item:last-child { border-bottom: none; }
                    .meal-meta {
                        display: flex;
                        justify-content: space-between;
                        margin-bottom: 5px;
                    }
                    .meal-type { 
                        font-weight: bold; 
                        color: var(--accent); 
                        text-transform: uppercase; 
                        font-size: 0.75em;
                        letter-spacing: 1px;
                    }
                    .region-tag {
                        font-size: 0.75em;
                        background: #e8f5e9;
                        color: #2e7d32;
                        padding: 2px 8px;
                        border-radius: 10px;
                    }
                    .meal-name { 
                        display: block; 
                        font-size: 1.1em; 
                        font-weight: 600;
                        margin-bottom: 8px;
                    }
                    .macro-container {
                        display: flex;
                        gap: 10px;
                        font-size: 0.8em;
                        color: #666;
                        margin-top: 8px;
                    }
                    .macro-badge {
                        background: #f0f0f0;
                        padding: 2px 6px;
                        border-radius: 4px;
                    }
                    .macro-badge.protein { border-left: 3px solid #4caf50; }
                    .macro-badge.fiber { border-left: 3px solid #2196f3; }
                    .tags {
                        margin-top: 8px;
                        display: flex;
                        gap: 5px;
                        flex-wrap: wrap;
                    }
                    .tag {
                        font-size: 0.7em;
                        padding: 1px 6px;
                        border-radius: 3px;
                        color: white;
                    }
                    .tag.veg { background-color: #43a047; }
                    .tag.non-veg { background-color: #e53935; }
                    .tag.pcos { background-color: #8e24aa; }
                    .tag.low-gi { background-color: #00acc1; }
                    
                    .prep-reminder {
                        margin-top: 10px;
                        padding: 8px;
                        background-color: #fff3e0;
                        border-left: 4px solid #ff9800;
                        font-size: 0.85em;
                        color: #e65100;
                    }
                </style>
            </head>
            <body>
                <header>
                    <h1><xsl:value-of select="mealplan/title"/></h1>
                    <p>Optimized for South Indian Nutrition &amp; Fat Loss</p>
                </header>
                
                <div class="plan-container">
                    <xsl:apply-templates select="mealplan/day"/>
                </div>
            </body>
        </html>
    </xsl:template>

    <xsl:template match="day">
        <div class="day-card">
            <div class="day-header">
                <span><xsl:value-of select="@name"/></span>
                <span style="font-size: 0.7em; color: #999;"><xsl:value-of select="@date"/></span>
            </div>
            <ul class="meal-list">
                <xsl:apply-templates select="meal"/>
            </ul>
        </div>
    </xsl:template>

    <xsl:template match="meal">
        <li class="meal-item">
            <div class="meal-meta">
                <span class="meal-type"><xsl:value-of select="@type"/></span>
                <xsl:if test="region">
                    <span class="region-tag"><xsl:value-of select="region"/></span>
                </xsl:if>
            </div>
            
            <span class="meal-name"><xsl:value-of select="name"/></span>
            
            <div class="tags">
                <xsl:choose>
                    <xsl:when test="diet_type = 'Veg'">
                        <span class="tag veg">VEG</span>
                    </xsl:when>
                    <xsl:otherwise>
                        <span class="tag non-veg">NON-VEG</span>
                    </xsl:otherwise>
                </xsl:choose>
                <xsl:if test="gi = 'Low'">
                    <span class="tag low-gi">LOW GI</span>
                </xsl:if>
                <xsl:if test="pcos_friendly = 'true'">
                    <span class="tag pcos">PCOS FRIENDLY</span>
                </xsl:if>
            </div>

            <div class="macro-container">
                <span class="macro-badge protein">P: <xsl:value-of select="macros/protein"/>g</span>
                <span class="macro-badge fiber">F: <xsl:value-of select="macros/fiber"/>g</span>
                <span class="macro-badge carbs">C: <xsl:value-of select="macros/carbs"/>g</span>
            </div>

            <xsl:if test="prep_note">
                <div class="prep-reminder">
                    <strong>Prep: </strong> <xsl:value-of select="prep_note"/>
                </div>
            </xsl:if>
        </li>
    </xsl:template>

</xsl:stylesheet>
